using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.StoreSettings;
using Microsoft.EntityFrameworkCore;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddValidation();
builder.Services.AddHealthChecks();
builder.Services.AddDbContext<AppDbContext>(o => o.UseNpgsql(builder.Configuration.GetConnectionString("Db")));
builder.Services.AddOptions<StoreOptions>().Bind(builder.Configuration.GetSection("Store")).PostConfigure(o =>
{
    // Env vars carry lists as "a,b" (Store__PaymentMethods=COD,BankTransfer).
    var csv = builder.Configuration["Store:PaymentMethods"];
    if (!string.IsNullOrWhiteSpace(csv))
        o.PaymentMethods = csv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
});

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseMiddleware<ApiKeyMiddleware>();

app.MapHealthChecks("/health");
app.MapOpenApi();
if (app.Environment.IsDevelopment()) app.MapScalarApiReference();
StoreSettingsEndpoints.Map(app);

app.Run();

public partial class Program;
