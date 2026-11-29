using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.Extensions.Options;

namespace Ecom.Api.Features.StoreSettings;

public record StoreSettingsDto(string Name, string Currency, decimal FlatShipping, decimal FreeShippingOver, string[] PaymentMethods, string? Gstin);

public record StateItem(string Code, string Name);

public static class StoreSettingsEndpoints
{
    public static void Map(WebApplication app)
    {
        app.MapGet("/store/settings", (IOptions<StoreOptions> o) =>
        {
            var s = o.Value;
            return new StoreSettingsDto(s.Name, s.Currency, s.FlatShipping, s.FreeShippingOver, s.PaymentMethods, s.Gstin);
        });

        // The GST states an address may use (the storefront's address form).
        app.MapGet("/store/states", () => IndianStates.All.Select(s => new StateItem(s.Code, s.Name)).ToList());
    }
}
