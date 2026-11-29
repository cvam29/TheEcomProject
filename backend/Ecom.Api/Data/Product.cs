using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Ecom.Api.Data;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum ProductStatus { Draft, Active, Archived }

public class Product
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProductTypeId { get; set; }
    public Guid CategoryId { get; set; }
    public string Name { get; set; } = "";
    public string Slug { get; set; } = "";
    /// <summary>Sanitised HTML (see DescriptionSanitizer).</summary>
    public string Description { get; set; } = "";
    public ProductStatus Status { get; set; } = ProductStatus.Draft;
    /// <summary>Values keyed by the product type's attribute keys (jsonb).</summary>
    public JsonObject Attributes { get; set; } = new();
    public string[] Images { get; set; } = [];
    public string? HsnCode { get; set; }
    public decimal GstRate { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<ProductVariant> Variants { get; set; } = [];
}
