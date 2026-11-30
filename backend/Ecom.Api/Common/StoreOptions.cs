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
    /// <summary>The store's GST state code (e.g. "29"); a delivery to this state is intra-state (CGST + SGST). Must match the GSTIN's first two digits.</summary>
    public string? StateCode { get; set; }
    public string? LegalName { get; set; }
    public string? Address { get; set; }
    public string? UpiId { get; set; }
    public string? UpiPayee { get; set; }
    /// <summary>The storefront's base URL: order emails link to <c>{StorefrontUrl}/orders/{number}?token=</c>.</summary>
    public string? StorefrontUrl { get; set; }
}
