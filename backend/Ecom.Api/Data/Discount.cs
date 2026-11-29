using System.Text.Json.Serialization;

namespace Ecom.Api.Data;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum DiscountType { Percent, Fixed }

public class Discount
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    /// <summary>Stored upper-case (invariant), so a plain unique index is case-insensitive.</summary>
    public string Code { get; set; } = "";
    public DiscountType Type { get; set; }
    public decimal Value { get; set; }
    public decimal? MinSubtotal { get; set; }
    public DateTimeOffset? StartsAt { get; set; }
    public DateTimeOffset? EndsAt { get; set; }
    public int? MaxUses { get; set; }
    /// <summary>Only ever incremented by a conditional UPDATE (M7): <c>WHERE Id=@id AND (MaxUses IS NULL OR UsedCount &lt; MaxUses)</c>.</summary>
    public int UsedCount { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>Postgres xmin.</summary>
    public uint Version { get; set; }
}
