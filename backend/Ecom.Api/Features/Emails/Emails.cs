using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Invoices;
using Ecom.Api.Features.Orders;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using MimeKit;

namespace Ecom.Api.Features.Emails;

/// <summary>
/// Sends the fixed emails (spec §7.2 "Emails"). Callers invoke it after their transaction commits. It never throws: a disabled template
/// sends nothing, and a failed send is logged and never fails the action that caused it (no queue or retry in v1).
/// </summary>
public class Emails(AppDbContext db, IEmailTransport transport, IOptions<EmailOptions> email, IOptions<StoreOptions> store, ILogger<Emails> log)
{
    public Task TrySendAsync(string key, string to, IReadOnlyDictionary<string, string> values, EmailContext ctx) =>
        TryAsync(key, to, () => (values, ctx));

    /// <summary>
    /// The guard every event send goes through: building the content, rendering and sending all happen inside it, so nothing can
    /// throw back into an action that has already committed (a 500 there would invite a retry, and a second order).
    /// </summary>
    private async Task TryAsync(string key, string to, Func<(IReadOnlyDictionary<string, string> Values, EmailContext Ctx)> compose)
    {
        try
        {
            var t = await db.EmailTemplates.AsNoTracking().FirstOrDefaultAsync(x => x.Key == key);
            if (t is not { IsEnabled: true }) return;
            var (values, ctx) = compose();
            await SendAsync(t, to, values, ctx);
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Email {Key} to {To} was not sent", key, to);
        }
    }

    /// <summary>Renders and sends, whether or not the template is on; throws when the transport does (the test send reports it).</summary>
    public Task SendAsync(EmailTemplate t, string to, IReadOnlyDictionary<string, string> values, EmailContext ctx)
    {
        var r = EmailRenderer.Render(t, values, ctx);
        var m = new MimeMessage { Subject = r.Subject };
        var from = MailboxAddress.TryParse(email.Value.From ?? "", out var f) ? f : new MailboxAddress("", "store@localhost");
        if (string.IsNullOrEmpty(from.Name)) from.Name = store.Value.Name;
        m.From.Add(from);
        m.To.Add(MailboxAddress.Parse(to));
        m.Body = new BodyBuilder { HtmlBody = r.Html, TextBody = r.Text }.ToMessageBody();
        return transport.SendAsync(m, CancellationToken.None);
    }

    /// <summary>
    /// An order email to the order's address. <paramref name="amount"/> is the payment just recorded (PaymentReceived, as
    /// <c>amount_paid</c>) or the money refunded (OrderCancelled, ReturnRecorded, as <c>refund_amount</c>).
    /// </summary>
    public Task OrderAsync(string key, Order o, decimal? amount = null) => TryAsync(key, o.Email, () => OrderContent(key, o, amount));

    public (IReadOnlyDictionary<string, string> Values, EmailContext Ctx) OrderContent(string key, Order o, decimal? amount = null)
    {
        var s = store.Value;
        var link = string.IsNullOrWhiteSpace(s.StorefrontUrl) ? null
            : $"{s.StorefrontUrl.TrimEnd('/')}/orders/{Uri.EscapeDataString(o.Number)}?token={Uri.EscapeDataString(o.AccessToken)}";
        var upi = key == EmailKeys.OrderConfirmation ? UpiLink.Of(o, s) : null;
        var values = new Dictionary<string, string>
        {
            ["customer_name"] = o.ShippingAddress.FullName,
            ["store_name"] = s.Name,
            ["order_number"] = "#" + o.Number,
            ["order_total"] = IndianMoney.Format(o.Total),
            ["amount_paid"] = IndianMoney.Format(key == EmailKeys.PaymentReceived && amount is { } paid ? paid : o.AmountPaid),
            ["balance_due"] = IndianMoney.Format(OrderMoney.BalanceDue(o)),
            ["refund_amount"] = IndianMoney.Format(key != EmailKeys.PaymentReceived && amount is { } refund ? refund : o.AmountRefunded),
            ["order_link"] = link ?? "",
        };
        if (upi is not null) values["upi_link"] = upi;

        var a = o.ShippingAddress;
        var address = new EmailBox("Delivering to",
            [new EmailRow(a.FullName, Note: string.Join(", ", new[] { a.Line1, a.Line2, $"{a.City} {a.Pincode}" }.Where(x => !string.IsNullOrWhiteSpace(x))))]);
        List<EmailRow> items =
        [
            .. o.Lines.OrderBy(l => l.Id).Select(l => new EmailRow(l.ProductName, IndianMoney.Format(l.LineTotal), $"{l.VariantName}, quantity {l.Quantity}")),
        ];
        if (o.DiscountTotal > 0) items.Add(new EmailRow(o.DiscountCode is null ? "Discount" : $"Discount {o.DiscountCode}", "-" + IndianMoney.Format(o.DiscountTotal)));
        items.Add(new EmailRow("Shipping", o.ShippingTotal == 0 ? "Free" : IndianMoney.Format(o.ShippingTotal)));
        items.Add(new EmailRow("Total", IndianMoney.Format(o.Total), Strong: true));
        var money = new EmailBox(null,
        [
            new EmailRow("Order total", IndianMoney.Format(o.Total)),
            new EmailRow("Paid", IndianMoney.Format(o.AmountPaid)),
            new EmailRow("Balance due", IndianMoney.Format(OrderMoney.BalanceDue(o)), Strong: true),
        ]);
        IReadOnlyList<EmailBox> boxes = key switch
        {
            EmailKeys.OrderConfirmation => [new EmailBox(null, items), address],
            EmailKeys.PaymentReceived => [money],
            EmailKeys.OrderShipped => [address],
            EmailKeys.OrderCancelled => [new EmailBox(null, items)],
            _ => [],
        };
        return (values, new EmailContext(s.Name, link, boxes, upi));
    }

    /// <summary>The sample a preview or test send is filled with: order #1042 for the order emails, sample links for the account ones.</summary>
    public (IReadOnlyDictionary<string, string> Values, EmailContext Ctx) Sample(string key)
    {
        var s = store.Value;
        if (key == EmailKeys.Welcome || key == EmailKeys.PasswordReset)
        {
            var url = key == EmailKeys.Welcome
                ? Link(email.Value.CustomerConfirmUrl, ("userId", "00000000-0000-0000-0000-000000000000"), ("code", "sample"))
                : Link(email.Value.CustomerResetUrl, ("email", SampleOrder.Email), ("code", "sample"));
            var values = new Dictionary<string, string> { ["customer_name"] = SampleOrder.ShippingAddress.FullName, ["store_name"] = s.Name };
            values[key == EmailKeys.Welcome ? "confirm_link" : "reset_link"] = url ?? "";
            return (values, new EmailContext(s.Name, url));
        }
        return OrderContent(key, SampleOrder, key == EmailKeys.PaymentReceived ? 1000m : key == EmailKeys.ReturnRecorded ? 899m : null);
    }

    /// <summary><paramref name="baseUrl"/> plus the URL-encoded query, or null when the base isn't configured (then there's no button).</summary>
    public static string? Link(string? baseUrl, params (string Name, string Value)[] query) =>
        string.IsNullOrWhiteSpace(baseUrl) ? null
            : baseUrl + (baseUrl.Contains('?') ? "&" : "?") + string.Join("&", query.Select(q => $"{q.Name}={Uri.EscapeDataString(q.Value)}"));

    private static readonly Order SampleOrder = new()
    {
        Number = "1042", Email = "ananya.rao@gmail.com", AccessToken = "sample", PaymentMethod = "UPI",
        ShippingAddress = new ShippingAddress("Ananya Rao", "9820014471", "14 Lake View Road", "Indiranagar", "Bengaluru", "29", "560038"),
        Subtotal = 3398m, DiscountCode = "FIRST200", DiscountTotal = 200m, ShippingTotal = 0m, Total = 3198m, AmountPaid = 1000m,
        Lines =
        [
            new OrderLine { Id = Guid.CreateVersion7(), ProductName = "Whey Protein Isolate", VariantName = "Chocolate, 1 kg", Quantity = 1, LineTotal = 2499m },
            new OrderLine { Id = Guid.CreateVersion7(), ProductName = "Creatine Monohydrate", VariantName = "250 g", Quantity = 1, LineTotal = 899m },
        ],
    };
}
