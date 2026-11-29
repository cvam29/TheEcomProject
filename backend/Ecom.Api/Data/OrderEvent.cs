namespace Ecom.Api.Data;

public enum OrderEventKind { Status, Note, Address, Payment, Refund, Return, Invoice }

/// <summary>Append-only order timeline and audit trail (staff notes included). Never edited or deleted.</summary>
public class OrderEvent
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OrderId { get; set; }
    public DateTimeOffset At { get; set; } = DateTimeOffset.UtcNow;
    public Guid? ByUserId { get; set; }
    public OrderEventKind Kind { get; set; }
    public string Text { get; set; } = "";
}

public static class OrderEvents
{
    /// <summary>Adds an event to the context; it is saved with the caller's SaveChanges (same transaction as the change it records).</summary>
    public static void Add(AppDbContext db, Order o, OrderEventKind kind, string text, Guid? byUserId) =>
        db.OrderEvents.Add(new OrderEvent { OrderId = o.Id, Kind = kind, Text = text, ByUserId = byUserId });
}
