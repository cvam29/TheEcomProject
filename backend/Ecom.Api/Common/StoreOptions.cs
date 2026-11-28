namespace Ecom.Api.Common;

public class StoreOptions
{
    public string Name { get; set; } = "Store";
    public string Currency { get; set; } = "INR";
    public decimal FlatShipping { get; set; }
    public decimal FreeShippingOver { get; set; }
    public string[] PaymentMethods { get; set; } = ["COD"];
}
