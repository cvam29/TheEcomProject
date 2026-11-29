using Ecom.Api.Data;

namespace Ecom.Api.Features.Orders;

/// <summary>Spec §7.2 "Money on the order": everything is recomputed from the payment rows, and refunds never create a balance due.</summary>
public static class OrderMoney
{
    /// <summary>
    /// AmountPaid = Σ successful Payment rows; AmountRefunded = Σ Refund rows. PaymentStatus, in order of precedence:
    /// any refund → PartiallyRefunded while AmountRefunded &lt; AmountPaid, else Refunded; otherwise Unpaid at 0,
    /// PartiallyPaid below NetTotal (Total − ReturnedTotal), Paid at or above it.
    /// </summary>
    public static void Recalculate(Order o, IReadOnlyCollection<OrderPayment> rows)
    {
        o.AmountPaid = rows.Where(r => r.Kind == PaymentKind.Payment && r.Result == PaymentResult.Successful).Sum(r => r.Amount);
        o.AmountRefunded = rows.Where(r => r.Kind == PaymentKind.Refund && r.Result == PaymentResult.Successful).Sum(r => r.Amount);
        var net = o.Total - o.ReturnedTotal;
        o.PaymentStatus =
            o.AmountRefunded > 0 ? (o.AmountRefunded < o.AmountPaid ? PaymentStatus.PartiallyRefunded : PaymentStatus.Refunded)
            : o.AmountPaid == 0 ? PaymentStatus.Unpaid
            : o.AmountPaid < net ? PaymentStatus.PartiallyPaid
            : PaymentStatus.Paid;
    }

    /// <summary>0 when Cancelled, else max(0, Total − ReturnedTotal − AmountPaid).</summary>
    public static decimal BalanceDue(Order o) => o.BalanceDue;

    /// <summary>Money the store still holds for this order: AmountPaid − AmountRefunded.</summary>
    public static decimal Held(Order o) => o.AmountPaid - o.AmountRefunded;
}
