namespace Ecom.Api.Data;

public enum PaymentKind { Payment, Refund }

public enum PaymentResult { Successful, Failed }

/// <summary>
/// One payment attempt or refund, recorded by staff (spec §7.2 "Orders and payment"). Failed attempts are kept but never count.
/// Refunds are always Successful. Amount is always positive (CHECK constraint). Rows are never edited or deleted.
/// </summary>
public class OrderPayment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OrderId { get; set; }
    public PaymentKind Kind { get; set; }
    public string Method { get; set; } = "";
    public decimal Amount { get; set; }
    public PaymentResult Result { get; set; }
    public string? Reference { get; set; }
    public string? Note { get; set; }
    /// <summary>The return this refund belongs to (returns come in M8.6; no FK until that table exists).</summary>
    public Guid? ReturnId { get; set; }
    public Guid? RecordedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
