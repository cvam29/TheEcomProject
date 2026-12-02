namespace Ecom.Api.Data;

/// <summary>A verified buyer's rating of a product (spec 2026-12-02-product-reviews). One per (ProductId, Email).</summary>
public class Review
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProductId { get; set; }
    /// <summary>The order the buyer reviewed from; proves the purchase.</summary>
    public Guid OrderId { get; set; }
    /// <summary>The order's email, lower-cased: the buyer's identity for guests and account holders alike. Never shown publicly.</summary>
    public string Email { get; set; } = "";
    /// <summary>"First L." from the order's shipping name.</summary>
    public string DisplayName { get; set; } = "";
    public int Rating { get; set; }
    public string? Body { get; set; }
    /// <summary>Hidden by staff: left out of the product page, its count and its average.</summary>
    public bool Hidden { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
