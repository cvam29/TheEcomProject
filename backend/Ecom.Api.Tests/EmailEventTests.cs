using System.Net;
using System.Net.Http.Json;
using Ecom.Api.Features.Emails;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using MimeKit;
using static Ecom.Api.Tests.CartHelpers;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.Mgmt;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

/// <summary>Spec §7.2 "Emails": each event sends its email after the commit, a failed send never fails the action, links never hit the API.</summary>
[Collection("api")]
public class EmailEventTests(ApiFactory f)
{
    private const string Shop = ApiFactory.Storefront;

    private MimeMessage One(string to, string subjectPart)
    {
        var all = f.Mail.To(to);
        return Assert.Single(all, m => (m.Subject ?? "").Contains(subjectPart));
    }

    private static string Button(MimeMessage m) => Assert.Single(MemoryTransport.Links(m), l => !l.StartsWith("upi:"));

    private async Task<(string Number, string Token, string Email)> GuestOrder(string method = "COD", decimal price = 1000m)
    {
        var email = GuestEmail();
        var (number, token, _) = await NewOrder(f, price: price, method: method, email: email);
        return (number, token, email);
    }

    private async Task SetEnabled(string key, bool on) =>
        await Db(f, db => db.EmailTemplates.Where(t => t.Key == key).ExecuteUpdateAsync(s => s.SetProperty(t => t.IsEnabled, on)));

    [Fact]
    public async Task PlaceOrder_SendsConfirmation_AfterCommit()
    {
        var email = GuestEmail();
        bool? committed = null;
        // Read from another connection while the message is being sent: only committed rows are visible there.
        f.Mail.OnSend(email, async _ => committed = await Db(f, db => db.Orders.AnyAsync(o => o.Email == email)));
        var (number, token, _) = await NewOrder(f, email: email);

        Assert.True(committed);
        var m = One(email, $"order #{number} is confirmed");
        Assert.Equal("orders@example.test", m.From.Mailboxes.Single().Address);
        Assert.Contains("Thanks, Asha Rao. Your order is in", m.HtmlBody);
        Assert.Contains("Delivering to", m.HtmlBody);
        Assert.Equal($"{Shop}/orders/{number}?token={token}", Button(m));
        Assert.Contains($"View your order: {Shop}/orders/{number}?token={token}", m.TextBody);
    }

    [Fact]
    public async Task PlaceOrder_UpiOrder_ConfirmationHasUpiLink()
    {
        var (number, _, email) = await GuestOrder("UPI", price: 1000m);
        var m = One(email, "is confirmed");
        var upi = Assert.Single(MemoryTransport.Links(m), l => l.StartsWith("upi:"));
        Assert.StartsWith("upi://pay?pa=demostore@okhdfcbank&", upi);
        Assert.Contains($"tn=Order%20{number}", upi);

        var (_, _, cod) = await GuestOrder("COD");
        Assert.DoesNotContain(MemoryTransport.Links(One(cod, "is confirmed")), l => l.StartsWith("upi:"));
    }

    [Fact]
    public async Task OrderEmails_LinkToStorefront_NotApi()
    {
        var (number, _, email) = await GuestOrder("UPI");
        var owner = await Owner(f);
        await Is(await Pay(owner, number, 100m), HttpStatusCode.Created);
        await Ship(owner, number);
        var sent = f.Mail.To(email);
        Assert.Equal(3, sent.Count); // confirmation, payment, shipped
        foreach (var m in sent)
        {
            Assert.All(MemoryTransport.Links(m), l => Assert.True(l.StartsWith(Shop + "/") || l.StartsWith("upi://"), l));
            Assert.DoesNotContain("localhost", m.HtmlBody);
            Assert.DoesNotContain("localhost", m.TextBody);
        }
    }

    [Fact]
    public async Task FailedSend_DoesNotFailOrder()
    {
        var email = GuestEmail();
        f.Mail.OnSend(email, _ => throw new IOException("SMTP is down"));
        var v = await OneVariant(f);
        var res = await f.Anonymous().PostAsJsonAsync("/store/orders", Body([Line(v)], email: email));
        await Is(res, HttpStatusCode.Created);
        var number = (await res.Json()).GetProperty("number").GetString()!;
        Assert.Equal(9, await Stock(f, v));
        Assert.Equal(email, (await OrderRow(f, number)).Email);
        Assert.Empty(f.Mail.To(email));
    }

    [Fact]
    public async Task RolledBackOrder_SendsNothing()
    {
        var email = GuestEmail();
        var v = await OneVariant(f, stock: 1);
        await AssertConflict(await f.Anonymous().PostAsJsonAsync("/store/orders", Body([Line(v, 2)], email: email)), "out_of_stock");
        var code = await NewDiscount(f, maxUses: 1);
        await Place(f.Anonymous(), Body([Line(await OneVariant(f, price: 500m))], discountCode: code));
        await AssertConflict(await f.Anonymous().PostAsJsonAsync("/store/orders", Body([Line(v)], email: email, discountCode: code)), "discount_invalid");
        Assert.Empty(f.Mail.To(email));
    }

    [Fact]
    public async Task Render_DisabledTemplate_NotSent()
    {
        await SetEnabled(EmailKeys.OrderConfirmation, false);
        try
        {
            var (_, _, email) = await GuestOrder();
            Assert.Empty(f.Mail.To(email));
        }
        finally { await SetEnabled(EmailKeys.OrderConfirmation, true); }
        var (_, _, after) = await GuestOrder();
        Assert.Single(f.Mail.To(after));
    }

    [Fact]
    public async Task SuccessfulPayment_SendsPaymentReceived_FailedDoesNot()
    {
        var (number, _, email) = await GuestOrder(price: 1000m);
        var owner = await Owner(f);
        await Is(await Pay(owner, number, 300m, result: "Failed"), HttpStatusCode.Created);
        Assert.DoesNotContain(f.Mail.To(email), m => (m.Subject ?? "").Contains("We received"));

        await Is(await Pay(owner, number, 300m), HttpStatusCode.Created);
        var m = One(email, "We received");
        Assert.Equal($"We received ₹300.00 for order #{number}", m.Subject);
        Assert.Contains("Balance due: ₹700.00.", m.TextBody);
    }

    [Fact]
    public async Task Ship_SendsShipped_WithInvoiceLink()
    {
        var (number, token, email) = await GuestOrder();
        var owner = await Owner(f);
        await Is(await SetStatus(owner, number, "Confirmed"), HttpStatusCode.OK);
        Assert.Single(f.Mail.To(email)); // confirming the order sends nothing
        await Is(await SetStatus(owner, number, "Shipped"), HttpStatusCode.OK);

        var m = One(email, "is on its way");
        var link = Button(m);
        Assert.Equal($"{Shop}/orders/{number}?token={token}", link);
        // The storefront page behind the link reads the order with this token, and the order now carries its invoice.
        var order = await (await f.Anonymous().GetAsync($"/store/orders/{number}?token={QueryHelpers.ParseQuery(new Uri(link).Query)["token"]}")).Json();
        Assert.StartsWith("INV", order.GetProperty("invoice").GetProperty("number").GetString());

        await Is(await SetStatus(owner, number, "Delivered"), HttpStatusCode.OK);
        One(email, "was delivered");
    }

    [Fact]
    public async Task Cancel_SendsCancelled()
    {
        var (number, _, email) = await GuestOrder();
        var owner = await Owner(f);
        await Is(await Pay(owner, number, 200m), HttpStatusCode.Created);
        await Is(await Cancel(owner, number, new { method = "BankTransfer" }), HttpStatusCode.OK);
        Assert.Equal($"Order #{number} was cancelled", One(email, "cancelled").Subject);
    }

    [Fact]
    public async Task CustomerCancel_SendsCancelled()
    {
        var v = await OneVariant(f);
        var (c, email) = await NewCustomer(f);
        var number = (await Place(c, Body([Line(v)], email: email))).GetProperty("number").GetString()!;
        await Ok(c.PostAsync($"/store/me/orders/{number}/cancel", null));
        One(email, "was cancelled");
    }

    [Fact]
    public async Task GuestCancel_SendsCancelled()
    {
        var (number, token, email) = await GuestOrder();
        await Ok(f.Anonymous().PostAsync($"/store/orders/{number}/cancel?token={token}", null));
        One(email, "was cancelled");
        // a refused cancel sends nothing more
        await AssertConflict(await f.Anonymous().PostAsync($"/store/orders/{number}/cancel?token={token}", null), "invalid_transition");
        One(email, "was cancelled");
    }

    [Fact]
    public async Task CartCheckout_SendsConfirmation()
    {
        var v = await OneVariant(f);
        var (_, token, url) = await NewCart(f);
        var guest = Guest(f, token);
        await Ok(SetLine(guest, url, v, 1));
        var email = GuestEmail();
        var res = await guest.PostAsJsonAsync($"{url}/checkout", CheckoutBody(email));
        await Expect(res, HttpStatusCode.Created);
        var number = (await res.Json()).GetProperty("number").GetString()!;
        One(email, $"order #{number} is confirmed");

        // the refused second checkout sends nothing
        await AssertConflict(await guest.PostAsJsonAsync($"{url}/checkout", CheckoutBody(email)), "cart_closed");
        Assert.Single(f.Mail.To(email));
    }

    [Fact(Skip = "M8.6: returns are skipped for now; the ReturnRecorded template is seeded but nothing sends it yet")]
    public Task Return_SendsReturnRecorded() => Task.CompletedTask;

    // ---- account emails (Identity's hook) ----

    private async Task<string> Register()
    {
        var email = $"c-{Guid.NewGuid():N}@example.com";
        await Is(await f.Anonymous().PostAsJsonAsync("/auth/register", new { email, password = ApiFactory.DemoPassword }), HttpStatusCode.OK);
        return email;
    }

    [Fact]
    public async Task Register_SendsWelcome_WithStorefrontConfirmLink()
    {
        var email = await Register();
        var m = One(email, "Welcome");
        var link = Button(m);
        Assert.StartsWith(Shop + "/account/confirm?userId=", link);
        var q = QueryHelpers.ParseQuery(new Uri(link).Query);
        Assert.Equal((await f.UserIdAsync(email)).ToString(), q["userId"]);
        Assert.False(string.IsNullOrEmpty(q["code"]));
        Assert.DoesNotContain("localhost", m.HtmlBody);

        // asking for the link again sends the same template, titled "Confirm your email"
        await Is(await f.Anonymous().PostAsJsonAsync("/auth/resendConfirmationEmail", new { email }), HttpStatusCode.OK);
        Assert.StartsWith(Shop + "/account/confirm?userId=", Button(One(email, "Confirm your email")));
    }

    private async Task Confirm(string email)
    {
        var q = QueryHelpers.ParseQuery(new Uri(Button(One(email, "Welcome"))).Query);
        var res = await f.Anonymous().GetAsync($"/auth/confirmEmail?userId={Uri.EscapeDataString(q["userId"]!)}&code={Uri.EscapeDataString(q["code"]!)}");
        await Is(res, HttpStatusCode.OK);
    }

    [Fact]
    public async Task ConfirmEmail_WithCodeFromLink_Succeeds()
    {
        var email = await Register();
        await Confirm(email);
        Assert.True(await Db(f, db => db.Users.Where(u => u.Email == email).Select(u => u.EmailConfirmed).SingleAsync()));
    }

    private async Task<string> ResetLink(string email, string startsWith)
    {
        await Is(await f.Anonymous().PostAsJsonAsync("/auth/forgotPassword", new { email }), HttpStatusCode.OK);
        var link = Button(One(email, "Reset your"));
        Assert.StartsWith($"{startsWith}?email={Uri.EscapeDataString(email)}&code=", link);
        return link;
    }

    [Fact]
    public async Task ForgotPassword_Staff_UsesStaffResetUrl()
    {
        var owner = await Owner(f);
        var email = $"u-{Guid.NewGuid():N}@demo.local";
        await Is(await owner.PostAsJsonAsync("/admin/staff", new { email, fullName = "Reset Me", password = ApiFactory.DemoPassword, roles = Array.Empty<string>() }),
            HttpStatusCode.Created);
        Assert.True(await Db(f, db => db.Users.Where(u => u.Email == email).Select(u => u.EmailConfirmed).SingleAsync())); // staff are auto-confirmed
        await ResetLink(email, "https://admin.example.test/reset-password");
    }

    [Fact]
    public async Task ForgotPassword_UnconfirmedCustomer_SendsNothing()
    {
        var email = await Register();
        await Is(await f.Anonymous().PostAsJsonAsync("/auth/forgotPassword", new { email }), HttpStatusCode.OK);
        Assert.DoesNotContain(f.Mail.To(email), m => (m.Subject ?? "").Contains("Reset"));
    }

    [Fact]
    public async Task ForgotPassword_ConfirmedCustomer_UsesCustomerResetUrl()
    {
        var email = await Register();
        await Confirm(email);
        var link = await ResetLink(email, Shop + "/account/reset");

        // the storefront's reset page posts the code from its link to Identity
        var code = QueryHelpers.ParseQuery(new Uri(link).Query)["code"].ToString();
        await Is(await f.Anonymous().PostAsJsonAsync("/auth/resetPassword", new { email, resetCode = code, newPassword = "N3w-Passw0rd!" }), HttpStatusCode.OK);
        await Is(await f.LoginAsync(email, "N3w-Passw0rd!"), HttpStatusCode.OK);
    }
}
