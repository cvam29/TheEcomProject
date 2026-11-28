namespace Ecom.Api.Common;

public class StoreOptions
{
    public string Name { get; set; } = "Store";
    public string Currency { get; set; } = "INR";
    public decimal FlatShipping { get; set; }
    public decimal FreeShippingOver { get; set; }
    public string[] PaymentMethods { get; set; } = ["COD"];
    /// <summary>The store's GSTIN; null when the store isn't GST-registered (an empty setting counts as unset).</summary>
    public string? Gstin { get; set; }
}
