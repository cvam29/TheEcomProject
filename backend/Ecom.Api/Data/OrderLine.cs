using System.Text.Json.Nodes;

namespace Ecom.Api.Data;

public class OrderLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OrderId { get; set; }
    public Guid VariantId { get; set; }
    public string ProductName { get; set; } = "";
    public string VariantName { get; set; } = "";
    public string Sku { get; set; } = "";
    /// <summary>Snapshot of the product's slug when the order was placed ("" on orders placed before SF0).</summary>
    public string ProductSlug { get; set; } = "";
    /// <summary>Snapshot of the product's first image URL when the order was placed.</summary>
    public string? Image { get; set; }
    /// <summary>Snapshot of the variant's options when the order was placed ({} on orders placed before SF0).</summary>
    public JsonObject Options { get; set; } = new();
    public decimal UnitPrice { get; set; }
    public int Quantity { get; set; }
    /// <summary>UnitPrice × Quantity, before the discount.</summary>
    public decimal LineTotal { get; set; }
    /// <summary>This line's share of the order discount.</summary>
    public decimal LineDiscount { get; set; }
    public string? HsnCode { get; set; }
    public decimal GstRate { get; set; }
    /// <summary>TaxableValue + Cgst + Sgst + Igst = LineTotal − LineDiscount.</summary>
    public decimal TaxableValue { get; set; }
    public decimal Cgst { get; set; }
    public decimal Sgst { get; set; }
    public decimal Igst { get; set; }
}
