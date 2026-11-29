using System.Text.Json.Nodes;

namespace Ecom.Api.Data;

public class ProductVariant
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProductId { get; set; }
    public string Sku { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>Option name to value, e.g. {"Size":"1kg"} (jsonb).</summary>
    public JsonObject Options { get; set; } = new();
    public decimal Price { get; set; }
    public decimal? CompareAtPrice { get; set; }
    public int Stock { get; set; }
    public bool TrackInventory { get; set; } = true;
    public int LowStockThreshold { get; set; } = 5;
    public int SortOrder { get; set; }
    /// <summary>Postgres xmin; changes on every write, so a stale edit cannot overwrite a sale.</summary>
    public uint Version { get; set; }
}
