namespace Ecom.Api.Data;

public enum OrderStatus { Pending, Confirmed, Shipped, Delivered, Cancelled }

public enum PaymentStatus { Unpaid, PartiallyPaid, Paid, PartiallyRefunded, Refunded }

/// <summary>The delivery address as placed (jsonb). Editing a saved address never changes it.</summary>
public record ShippingAddress(string FullName, string Phone, string Line1, string? Line2, string City, string StateCode, string Pincode);

/// <summary>
/// An order with everything snapshotted at placement: prices, product names, address and the GST breakdown (spec §7.2, §7.7).
/// Tax totals include the shipping line; TaxableTotal + CgstTotal + SgstTotal + IgstTotal = Total exactly.
/// </summary>
public class Order
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    /// <summary>Human-readable, unique: digits from the <c>order_numbers</c> sequence (starts at 1001). Shown as "#1001".</summary>
    public string Number { get; set; } = "";
    /// <summary>The placing customer, or null for a guest. Never looked up by email.</summary>
    public Guid? UserId { get; set; }
    public string Email { get; set; } = "";
    /// <summary>32 random bytes, base64url. Guests read the order with it; compared in constant time.</summary>
    public string AccessToken { get; set; } = "";
    public OrderStatus Status { get; set; } = OrderStatus.Pending;
    public PaymentStatus PaymentStatus { get; set; } = PaymentStatus.Unpaid;
    public string PaymentMethod { get; set; } = "";
    public decimal AmountPaid { get; set; }
    public decimal AmountRefunded { get; set; }
    /// <summary>Returned goods' value over all returns (M8.6).</summary>
    public decimal ReturnedTotal { get; set; }
    public decimal Subtotal { get; set; }
    public string? DiscountCode { get; set; }
    public decimal DiscountTotal { get; set; }
    public decimal ShippingTotal { get; set; }
    public decimal Total { get; set; }
    public ShippingAddress ShippingAddress { get; set; } = null!;
    public string? BuyerGstin { get; set; }
    /// <summary>GST state code of the delivery address; intra-state when it equals Store:StateCode.</summary>
    public string PlaceOfSupply { get; set; } = "";
    public decimal TaxableTotal { get; set; }
    public decimal CgstTotal { get; set; }
    public decimal SgstTotal { get; set; }
    public decimal IgstTotal { get; set; }
    public decimal ShippingTaxable { get; set; }
    public decimal ShippingCgst { get; set; }
    public decimal ShippingSgst { get; set; }
    public decimal ShippingIgst { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    /// <summary>Postgres xmin.</summary>
    public uint Version { get; set; }
    public List<OrderLine> Lines { get; set; } = [];

    /// <summary>Spec "Money on the order": 0 when Cancelled, else max(0, Total − ReturnedTotal − AmountPaid). Not stored.</summary>
    public decimal BalanceDue => Due(Status, Total, ReturnedTotal, AmountPaid);

    public static decimal Due(OrderStatus status, decimal total, decimal returnedTotal, decimal amountPaid) =>
        status == OrderStatus.Cancelled ? 0m : Math.Max(0m, total - returnedTotal - amountPaid);
}
