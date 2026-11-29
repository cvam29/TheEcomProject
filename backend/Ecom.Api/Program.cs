using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Data.Seed;
using Ecom.Api.Features.Catalog;
using Ecom.Api.Features.Staff;
using Ecom.Api.Features.Uploads;
using Azure.Storage.Blobs;
using Ecom.Api.Features.StoreSettings;
using Microsoft.EntityFrameworkCore;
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
});
// Not Bind(): the binder would append a JSON array to the default rates. Env vars give CSV (Tax__GstRates=0,5,18,40),
// appsettings a JSON array; either replaces the defaults.
builder.Services.AddOptions<TaxOptions>().Configure(o =>
{
    var section = builder.Configuration.GetSection("Tax:GstRates");
    var items = section.GetChildren().Select(c => c.Value).Concat(section.Value?.Split(',') ?? [])
        .Where(x => !string.IsNullOrWhiteSpace(x)).Select(x => decimal.Parse(x!.Trim(), System.Globalization.CultureInfo.InvariantCulture)).ToArray();
    if (items.Length > 0) o.GstRates = items;
});
// Built on first use, so an API without blob storage still starts.
builder.Services.AddSingleton(sp => new BlobServiceClient(sp.GetRequiredService<IConfiguration>()["Blob:ConnectionString"]
    ?? throw new InvalidOperationException("Blob:ConnectionString is not set")));
builder.Services.AddAuth();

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
app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/health");
app.MapOpenApi();
if (app.Environment.IsDevelopment()) app.MapScalarApiReference();
StoreSettingsEndpoints.Map(app);
app.MapGroup("/auth").MapIdentityApi<AppUser>();

var admin = app.MapAdmin();
MeEndpoints.Map(admin);
StaffEndpoints.Map(admin);
RoleEndpoints.Map(admin);
CategoryEndpoints.Map(admin);
ProductTypeEndpoints.Map(admin);
ProductEndpoints.Map(admin);
CollectionEndpoints.Map(admin);
UploadEndpoints.Map(admin);

app.Run();

public partial class Program;
