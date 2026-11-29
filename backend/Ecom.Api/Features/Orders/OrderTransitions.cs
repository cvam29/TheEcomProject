using Ecom.Api.Data;

namespace Ecom.Api.Features.Orders;

/// <summary>Allowed fulfilment moves (spec §7.2 "Transitions"). Anything not listed, including staying put, is refused.</summary>
public static class OrderTransitions
{
    private static readonly HashSet<(OrderStatus, OrderStatus)> Allowed =
    [
        (OrderStatus.Pending, OrderStatus.Confirmed), (OrderStatus.Pending, OrderStatus.Cancelled),
        (OrderStatus.Confirmed, OrderStatus.Shipped), (OrderStatus.Confirmed, OrderStatus.Cancelled),
        (OrderStatus.Shipped, OrderStatus.Delivered),
    ];

    public static bool CanMove(OrderStatus from, OrderStatus to) => Allowed.Contains((from, to));

    /// <summary>Where an order can go next, in enum order (for the admin's status buttons).</summary>
    public static OrderStatus[] Next(OrderStatus from) => Enum.GetValues<OrderStatus>().Where(to => CanMove(from, to)).ToArray();
}
