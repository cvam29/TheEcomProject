using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Data.Seed;
using Ecom.Api.Features.Carts;
using Ecom.Api.Features.Catalog;
using Ecom.Api.Features.Customers;
using Ecom.Api.Features.Dashboard;
using Ecom.Api.Features.Discounts;
using Ecom.Api.Features.Emails;
using Ecom.Api.Features.Invoices;
using Ecom.Api.Features.Orders;
using Ecom.Api.Features.Reviews;
using Ecom.Api.Features.Staff;
using Ecom.Api.Features.Uploads;
using Azure.Storage.Blobs;
using Ecom.Api.Features.StoreSettings;

using Microsoft.EntityFrameworkCore;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<DuplicateKey>(); // Postgres 23505 -> 409 duplicate
builder.Services.AddValidation();
builder.Services.AddHealthChecks();
builder.Services.AddDbContext<AppDbContext>(o => o.UseNpgsql(builder.Configuration.GetConnectionString("Db")));
builder.Services.AddOptions<StoreOptions>().Bind(builder.Configuration.GetSection("Store")).PostConfigure(o =>
{
    // Env vars carry lists as "a,b" (Store__PaymentMethods=COD,BankTransfer).
    var csv = builder.Configuration["Store:PaymentMethods"];
    if (!string.IsNullOrWhiteSpace(csv))
        o.PaymentMethods = csv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    if (string.IsNullOrWhiteSpace(o.Gstin)) o.Gstin = null;
}).Validate(o => o.Gstin is null || (o.Gstin.Length >= 2 && o.Gstin[..2] == o.StateCode),
    "Store:StateCode must equal the first two digits of Store:Gstin")
    // Both would otherwise fail quietly: a tax invoice with no supplier address (LegalName falls back to Name), or no UPI QR.
    .Validate(o => o.Gstin is null || !string.IsNullOrWhiteSpace(o.Address), "Store:Address is required with Store:Gstin (tax invoices print it)")
    .Validate(o => !o.PaymentMethods.Contains("UPI") || !string.IsNullOrWhiteSpace(o.UpiId), "Store:UpiId is required when Store:PaymentMethods offers UPI")
    .ValidateOnStart();
// A body that doesn't bind (malformed JSON, an integer enum) is a 400 ProblemDetails in every environment;
// Minimal APIs otherwise throw (a 500) in Development.
builder.Services.Configure<RouteHandlerOptions>(o => o.ThrowOnBadRequest = false);
// Enums travel as names only: an integer or undefined value is a 400, never a stored out-of-range enum.
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(allowIntegerValues: false)));
// Not Bind(): the binder would append a JSON array to the default rates. Env vars give CSV (Tax__GstRates=0,5,18,40),
// appsettings a JSON array; either replaces the defaults.
builder.Services.AddOptions<TaxOptions>().Configure(o =>
{
    var section = builder.Configuration.GetSection("Tax:GstRates");
    var items = section.GetChildren().Select(c => c.Value).Concat(section.Value?.Split(',') ?? [])
        .Where(x => !string.IsNullOrWhiteSpace(x)).Select(x => decimal.Parse(x!.Trim(), System.Globalization.CultureInfo.InvariantCulture)).ToArray();
    if (items.Length > 0) o.GstRates = items;
    // Scalars by hand too, since this replaces Bind().
    if (builder.Configuration["Tax:InvoicePrefix"]?.Trim() is { Length: > 0 } inv) o.InvoicePrefix = inv;
    if (builder.Configuration["Tax:CreditNotePrefix"]?.Trim() is { Length: > 0 } cn) o.CreditNotePrefix = cn;
}).Validate(o => o.PrefixesValid(),
    "Tax:InvoicePrefix and Tax:CreditNotePrefix must differ and be 1-4 letters, digits or '-' (an invoice number is at most 16 characters)").ValidateOnStart();
// Built on first use, so an API without blob storage still starts.
builder.Services.AddSingleton(sp => new BlobServiceClient(sp.GetRequiredService<IConfiguration>()["Blob:ConnectionString"]
    ?? throw new InvalidOperationException("Blob:ConnectionString is not set")));
builder.Services.AddAuth();
// Spec §7.2 "Emails": SMTP (MailKit) when Email:Smtp:Host is set, else the log. Links go to the storefront or the admin, never the API,
// so with SMTP on every link base must be set: a store that sends real mail with broken buttons fails at startup instead.
// Without SMTP the log stands in, which is only safe to fall into in Development: elsewhere it must be chosen (Email:Transport=Log),
// so a deploy that forgets the SMTP settings fails at startup instead of silently sending nothing.
var smtpOn = !string.IsNullOrWhiteSpace(builder.Configuration["Email:Smtp:Host"]);
var logChosen = string.Equals(builder.Configuration["Email:Transport"], "Log", StringComparison.OrdinalIgnoreCase);
var devEnv = builder.Environment.IsDevelopment();
builder.Services.AddOptions<EmailOptions>().Bind(builder.Configuration.GetSection("Email"))
    .Validate(_ => smtpOn || logChosen || devEnv,
        "Email:Smtp:Host is not set. Set the SMTP settings, or Email:Transport=Log to write emails to the log instead of sending them")
    .Validate(o => !smtpOn || MimeKit.MailboxAddress.TryParse(o.From ?? "", out _), "Email:From must be an email address when Email:Smtp:Host is set")
    .Validate(o => new[] { builder.Configuration["Store:StorefrontUrl"], o.CustomerConfirmUrl, o.CustomerResetUrl, o.StaffResetUrl }
            .All(u => string.IsNullOrWhiteSpace(u) ? !smtpOn : Uri.TryCreate(u, UriKind.Absolute, out var x) && x.Scheme is "http" or "https"),
        "Store:StorefrontUrl, Email:CustomerConfirmUrl, Email:CustomerResetUrl and Email:StaffResetUrl must be absolute http(s) URLs, and are required when Email:Smtp:Host is set")
    .ValidateOnStart();
if (smtpOn) builder.Services.AddSingleton<IEmailTransport, SmtpTransport>();
else builder.Services.AddSingleton<IEmailTransport, LogTransport>();
builder.Services.AddScoped<Emails>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<Microsoft.AspNetCore.Identity.IEmailSender<AppUser>, IdentityEmailSender>(); // replaces Identity's no-op sender
builder.Services.AddHostedService<CartCleanup>(); // daily: stale guest carts and old closed carts (Carts:GuestTtlDays)
// Fixed window per client IP on the public surfaces (/store, /auth); the limit is read per request so tests can vary it.
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = (ctx, _) =>
    {
        if (ctx.Lease.TryGetMetadata(MetadataName.RetryAfter, out var after)) ctx.HttpContext.Response.Headers.RetryAfter = ((int)after.TotalSeconds).ToString();
        return new ValueTask(Results.Problem(statusCode: StatusCodes.Status429TooManyRequests, title: "Too many requests").ExecuteAsync(ctx.HttpContext));
    };
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
    {
        var path = ctx.Request.Path;
        if (!path.StartsWithSegments("/store") && !path.StartsWithSegments("/auth")) return RateLimitPartition.GetNoLimiter("open");
        var limit = ctx.RequestServices.GetRequiredService<IConfiguration>().GetValue("RateLimit:PermitLimit", 120);
        return RateLimitPartition.GetFixedWindowLimiter(ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = limit, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 });
    });
});

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    // Production migrates with the EF bundle in CI (M9); everything else migrates here.
    if (!app.Environment.IsProduction())
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
    await Seeder.RunAsync(scope.ServiceProvider);
}

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseMiddleware<ApiKeyMiddleware>();
app.UseRateLimiter(); // after the key check, so RemoteIpAddress is the forwarded client IP
app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/health");
app.MapOpenApi();
if (app.Environment.IsDevelopment()) app.MapScalarApiReference();
StoreSettingsEndpoints.Map(app);
StoreCatalogEndpoints.Map(app);
StoreOrderEndpoints.Map(app);
CartEndpoints.Map(app);
AddressEndpoints.Map(app);
UpiLink.Map(app);
app.MapGroup("/auth").MapIdentityApi<AppUser>();

var admin = app.MapAdmin();
MeEndpoints.Map(admin);
StaffEndpoints.Map(admin);
RoleEndpoints.Map(admin);
CategoryEndpoints.Map(admin);
ProductTypeEndpoints.Map(admin);
ProductEndpoints.Map(admin);
CollectionEndpoints.Map(admin);
DiscountEndpoints.Map(admin);
OrderEndpoints.Map(admin);
AdminOrderEndpoints.Map(admin);
InvoiceEndpoints.Map(app, admin);
ReviewEndpoints.Map(app, admin);
CustomerEndpoints.Map(admin);
DashboardEndpoints.Map(admin);
UploadEndpoints.Map(admin);
EmailTemplateEndpoints.Map(admin);

app.Run();

public partial class Program;
