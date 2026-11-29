using Ecom.Api.Data;
using Ecom.Api.Features.Orders;

namespace Ecom.Api.Tests;

public class OrderTransitionTests
{
    private static readonly HashSet<(OrderStatus, OrderStatus)> Allowed =
    [
        (OrderStatus.Pending, OrderStatus.Confirmed), (OrderStatus.Pending, OrderStatus.Cancelled),
        (OrderStatus.Confirmed, OrderStatus.Shipped), (OrderStatus.Confirmed, OrderStatus.Cancelled),
        (OrderStatus.Shipped, OrderStatus.Delivered),
    ];

    public static TheoryData<OrderStatus, OrderStatus> AllPairs()
    {
        var d = new TheoryData<OrderStatus, OrderStatus>();
        foreach (var from in Enum.GetValues<OrderStatus>())
            foreach (var to in Enum.GetValues<OrderStatus>()) d.Add(from, to);
        return d;
    }

    [Theory]
    [MemberData(nameof(AllPairs))]
    public void Transitions_Table(OrderStatus from, OrderStatus to)
    {
        Assert.Equal(25, AllPairs().Count);
        Assert.Equal(Allowed.Contains((from, to)), OrderTransitions.CanMove(from, to));
    }
}
