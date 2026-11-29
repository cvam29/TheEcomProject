namespace Ecom.Api.Data;

/// <summary>Keyed by (CartId, VariantId). Deleting the variant deletes the line.</summary>
public class CartLine
{
    public Guid CartId { get; set; }
    public Guid VariantId { get; set; }
    public int Qty { get; set; }
    /// <summary>Lines are shown in the order they were first added.</summary>
    public DateTimeOffset AddedAt { get; set; } = DateTimeOffset.UtcNow;
}
