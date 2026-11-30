using Ecom.Api.Data;
using Ecom.Api.Features.Emails;

namespace Ecom.Api.Tests;

public class EmailRendererTests
{
    private static EmailTemplate T(string subject = "Order {{order_number}}", string heading = "Hi {{customer_name}}", string body = "Body",
        string? button = null) =>
        new() { Key = "K", Subject = subject, Heading = heading, Body = body, ButtonLabel = button, IsEnabled = true };

    private static readonly EmailContext Ctx = new("Demo Store");

    [Fact]
    public void Render_FillsKnown_LeavesUnknown()
    {
        var r = EmailRenderer.Render(T("Order {{order_number}} {{nope}}", body: "Paid {{amount_paid}}. {{ unknown }}{{also_unknown}}"),
            new Dictionary<string, string> { ["order_number"] = "#1042", ["amount_paid"] = "₹1,000.00" }, Ctx);
        Assert.Equal("Order #1042 {{nope}}", r.Subject);
        Assert.Contains("Paid ₹1,000.00. {{ unknown }}{{also_unknown}}", r.Html);
        Assert.Contains("Paid ₹1,000.00. {{ unknown }}{{also_unknown}}", r.Text);
        Assert.Contains("Demo Store", r.Html);
    }

    [Fact]
    public void Render_HtmlEncodesValues()
    {
        var r = EmailRenderer.Render(T(body: "<i>Staff</i> wrote {{customer_name}}"), new Dictionary<string, string> { ["customer_name"] = "<b>x</b>" },
            new EmailContext("A & B <Shop>"));
        Assert.DoesNotContain("<b>x</b>", r.Html);
        Assert.DoesNotContain("<i>Staff</i>", r.Html);
        Assert.Contains("Hi &lt;b&gt;x&lt;/b&gt;", r.Html);
        Assert.Contains("&lt;i&gt;Staff&lt;/i&gt;", r.Html);
        Assert.Contains("A &amp; B &lt;Shop&gt;", r.Html);
        Assert.Contains("Hi <b>x</b>", r.Text); // the text part is plain text
    }

    [Fact]
    public void Render_ParagraphsButtonAndBoxes()
    {
        var r = EmailRenderer.Render(T(body: "First line\nsame paragraph\n\nSecond paragraph", button: "View {{order_number}}"),
            new Dictionary<string, string> { ["order_number"] = "#7" },
            new EmailContext("Demo Store", ButtonUrl: "https://shop.example.test/orders/7?token=a&b=\"c\"",
                Boxes: [new EmailBox("Delivering to", [new EmailRow("Asha Rao", Note: "1 Test Street")])], UpiLink: "upi://pay?pa=x@y&am=1.00",
                Subject: "Confirm your email"));
        Assert.Equal("Confirm your email", r.Subject);
        Assert.Contains("First line<br>same paragraph</p>", r.Html);
        Assert.Contains(">Second paragraph</p>", r.Html);
        Assert.Contains("href=\"https://shop.example.test/orders/7?token=a&amp;b=&quot;c&quot;\"", r.Html);
        Assert.Contains(">View #7</a>", r.Html);
        Assert.Contains("href=\"upi://pay?pa=x@y&amp;am=1.00\"", r.Html);
        Assert.Contains("Delivering to", r.Html);
        Assert.Contains("1 Test Street", r.Text);
        Assert.Contains("View #7: https://shop.example.test/orders/7?token=a&b=\"c\"", r.Text);
    }

    [Fact]
    public void Render_NoUrl_NoButton_AndSubjectHasNoLineBreaks()
    {
        var r = EmailRenderer.Render(T(subject: "Hi {{customer_name}}", button: "Go"), new Dictionary<string, string> { ["customer_name"] = "A\r\nBcc: x@y" }, Ctx);
        Assert.Equal("Hi A Bcc: x@y", r.Subject);
        Assert.DoesNotContain("<a ", r.Html);
    }
}
