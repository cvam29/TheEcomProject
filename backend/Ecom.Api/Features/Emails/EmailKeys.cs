namespace Ecom.Api.Features.Emails;

/// <summary>A fixed email: its key, what the admin calls it, when it is sent, the placeholders it fills and its seeded wording.</summary>
public record EmailDefinition(string Key, string Name, string SentWhen, string[] Placeholders,
    string Subject, string Heading, string Body, string? ButtonLabel);

/// <summary>The eight fixed emails (spec §7.2 "Emails"). There is no create or delete: these are all there is.</summary>
public static class EmailKeys
{
    public const string OrderConfirmation = "OrderConfirmation";
    public const string PaymentReceived = "PaymentReceived";
    public const string OrderShipped = "OrderShipped";
    public const string OrderDelivered = "OrderDelivered";
    public const string OrderCancelled = "OrderCancelled";
    public const string ReturnRecorded = "ReturnRecorded";
    public const string Welcome = "Welcome";
    public const string PasswordReset = "PasswordReset";

    private static readonly string[] OrderValues =
        ["customer_name", "store_name", "order_number", "order_total", "amount_paid", "balance_due", "refund_amount", "order_link"];

    public static readonly EmailDefinition[] All =
    [
        new(OrderConfirmation, "Order confirmation", "A shopper places an order", [.. OrderValues, "upi_link"],
            "Your {{store_name}} order {{order_number}} is confirmed", "Thanks, {{customer_name}}. Your order is in",
            "We're getting order {{order_number}} ready. We'll email you again when it ships.", "View your order"),
        new(PaymentReceived, "Payment received", "Staff record a successful payment", OrderValues,
            "We received {{amount_paid}} for order {{order_number}}", "Payment received",
            "We've recorded {{amount_paid}} for order {{order_number}}. Balance due: {{balance_due}}.", "View your order"),
        new(OrderShipped, "Order shipped", "An order is marked as shipped", OrderValues,
            "Order {{order_number}} is on its way", "Your order is on its way",
            "Order {{order_number}} has left our store. Your invoice is on your order page.", "View your order"),
        new(OrderDelivered, "Order delivered", "An order is marked as delivered", OrderValues,
            "Order {{order_number}} was delivered", "Delivered",
            "Order {{order_number}} has reached you. If anything is wrong with it, reply to this email and we'll sort it out.", "View your order"),
        new(OrderCancelled, "Order cancelled", "An order is cancelled, by staff or by the shopper", OrderValues,
            "Order {{order_number}} was cancelled", "Your order was cancelled",
            "We've cancelled order {{order_number}}. If you paid for it, we'll refund the money to you.", null),
        new(ReturnRecorded, "Return recorded", "Staff record a return", OrderValues,
            "We've received your return for order {{order_number}}", "Return received",
            "Your return for order {{order_number}} has reached us. We're refunding {{refund_amount}} to you.", "View your order"),
        new(Welcome, "Welcome", "A shopper creates an account, or asks for the confirmation link again",
            ["customer_name", "store_name", "confirm_link"],
            "Welcome to {{store_name}}", "Welcome to {{store_name}}",
            "Your account is ready. Confirm your email address with the button below, so you can reset your password if you ever forget it.",
            "Confirm your email"),
        new(PasswordReset, "Password reset", "Someone asks to reset their password", ["customer_name", "store_name", "reset_link"],
            "Reset your {{store_name}} password", "Reset your password",
            "Use the button below to choose a new password. If you didn't ask for this, you can ignore this email.", "Choose a new password"),
    ];

    public static EmailDefinition? Find(string key) => All.FirstOrDefault(d => d.Key == key);
}
