namespace Ecom.Api.Data;

public enum CartStatus { Active, Converted, Merged }

/// <summary>
/// A server-side cart (spec §7.8). It never stores prices: every response reprices it through <c>Checkout</c>.
/// A guest cart has a <see cref="TokenHash"/> and no user; a customer cart has a user and no token (one Active cart per customer).
/// </summary>
public class Cart
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid? UserId { get; set; }
    /// <summary>SHA-256 of the guest token (32 random bytes, base64url). The token itself is never stored.</summary>
    public byte[]? TokenHash { get; set; }
    public CartStatus Status { get; set; } = CartStatus.Active;
    public string? DiscountCode { get; set; }
    /// <summary>GST state code for the tax preview; the delivery address decides the real place of supply at checkout.</summary>
    public string? StateCode { get; set; }
    /// <summary>Set when the cart is Converted.</summary>
    public string? OrderNumber { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    /// <summary>Postgres xmin: every change to the cart writes this row, so a change racing a checkout or merge loses (409 concurrency).</summary>
    public uint Version { get; set; }
    public List<CartLine> Lines { get; set; } = [];
}
