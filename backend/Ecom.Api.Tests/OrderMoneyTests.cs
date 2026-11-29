using Ecom.Api.Data;
using Ecom.Api.Features.Orders;

namespace Ecom.Api.Tests;

public class OrderMoneyTests
{
    private static OrderPayment Pay(decimal a) => new() { Kind = PaymentKind.Payment, Result = PaymentResult.Successful, Amount = a, Method = "UPI" };
    private static OrderPayment Failed(decimal a) => new() { Kind = PaymentKind.Payment, Result = PaymentResult.Failed, Amount = a, Method = "UPI" };
    private static OrderPayment Refund(decimal a) => new() { Kind = PaymentKind.Refund, Result = PaymentResult.Successful, Amount = a, Method = "UPI" };

    private static Order Calc(OrderPayment[] rows, decimal total = 1000m, decimal returned = 0m, OrderStatus status = OrderStatus.Confirmed)
    {
        var o = new Order { Total = total, ReturnedTotal = returned, Status = status };
        OrderMoney.Recalculate(o, rows);
        return o;
    }

    public static TheoryData<string, OrderPayment[], decimal, OrderStatus, PaymentStatus, decimal, decimal, decimal, decimal> Cases() => new()
    {
        // name, rows, returnedTotal, status, expected PaymentStatus, AmountPaid, AmountRefunded, BalanceDue, Held
        { "no rows", [], 0m, OrderStatus.Pending, PaymentStatus.Unpaid, 0m, 0m, 1000m, 0m },
        { "partial", [Pay(400m)], 0m, OrderStatus.Confirmed, PaymentStatus.PartiallyPaid, 400m, 0m, 600m, 400m },
        { "full", [Pay(600m), Pay(400m)], 0m, OrderStatus.Confirmed, PaymentStatus.Paid, 1000m, 0m, 0m, 1000m },
        { "failed ignored", [Failed(1000m), Pay(300m), Failed(5m)], 0m, OrderStatus.Confirmed, PaymentStatus.PartiallyPaid, 300m, 0m, 700m, 300m },
        { "only failed", [Failed(1000m)], 0m, OrderStatus.Confirmed, PaymentStatus.Unpaid, 0m, 0m, 1000m, 0m },
        { "full then refund part", [Pay(1000m), Refund(300m)], 0m, OrderStatus.Delivered, PaymentStatus.PartiallyRefunded, 1000m, 300m, 0m, 700m },
        { "refund all", [Pay(1000m), Refund(600m), Refund(400m)], 0m, OrderStatus.Delivered, PaymentStatus.Refunded, 1000m, 1000m, 0m, 0m },
        { "partial, refund it, pay again", [Pay(300m), Refund(300m), Pay(200m)], 0m, OrderStatus.Confirmed, PaymentStatus.PartiallyRefunded, 500m, 300m, 500m, 200m },
        { "cancelled, nothing paid", [], 0m, OrderStatus.Cancelled, PaymentStatus.Unpaid, 0m, 0m, 0m, 0m },
        { "cancelled, part paid", [Pay(300m)], 0m, OrderStatus.Cancelled, PaymentStatus.PartiallyPaid, 300m, 0m, 0m, 300m },
        { "cancelled, refunded", [Pay(300m), Refund(300m)], 0m, OrderStatus.Cancelled, PaymentStatus.Refunded, 300m, 300m, 0m, 0m },
        { "returned: paid on NetTotal", [Pay(600m)], 400m, OrderStatus.Delivered, PaymentStatus.Paid, 600m, 0m, 0m, 600m },
        { "returned: part paid on NetTotal", [Pay(500m)], 400m, OrderStatus.Delivered, PaymentStatus.PartiallyPaid, 500m, 0m, 100m, 500m },
        { "returned: nothing paid", [], 400m, OrderStatus.Delivered, PaymentStatus.Unpaid, 0m, 0m, 600m, 0m },
    };

    [Theory]
    [MemberData(nameof(Cases))]
    public void OrderMoney_Theory(string name, OrderPayment[] rows, decimal returned, OrderStatus status,
        PaymentStatus expected, decimal paid, decimal refunded, decimal due, decimal held)
    {
        var o = Calc(rows, returned: returned, status: status);
        Assert.True(expected == o.PaymentStatus, $"{name}: {o.PaymentStatus}");
        Assert.Equal(paid, o.AmountPaid);
        Assert.Equal(refunded, o.AmountRefunded);
        Assert.Equal(due, OrderMoney.BalanceDue(o));
        Assert.Equal(held, OrderMoney.Held(o));
    }

    [Fact]
    public void Refund_NeverAddsToBalanceDue()
    {
        var o = Calc([Pay(1000m), Refund(300m)]);
        Assert.Equal(0m, OrderMoney.BalanceDue(o));
        Assert.Equal(PaymentStatus.PartiallyRefunded, o.PaymentStatus);
    }
}
