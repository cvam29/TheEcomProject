using System.Net;
using System.Net.Http.Json;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Tests.CartHelpers;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.Mgmt;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

/// <summary>The test card payment for Online orders: POST /store/orders/{number}/pay?token= and /store/me/orders/{number}/pay.</summary>
[Collection("api")]
public class OnlinePaymentTests(ApiFactory f)
{
    private const string Good = "4242424242424242";
    private const string Declined = "4000000000000002";

    private static object Card(string number = Good, string expiry = "12/39", string cvc = "123", string name = "Asha Rao") =>
        new { cardNumber = number, expiry, cvc, name };

    private static string PayUrl(string number, string token) => $"/store/orders/{number}/pay?token={Uri.EscapeDataString(token)}";

    private Task<List<OrderPayment>> Rows(string number) =>
        Db(f, db => db.OrderPayments.AsNoTracking().Where(p => db.Orders.Any(o => o.Id == p.OrderId && o.Number == number)).ToListAsync());

    [Fact]
    public async Task Pay_Succeeds_RecordsMaskedRow_SendsEmail()
    {
        var email = GuestEmail();
        var (number, token, _) = await NewOrder(f, price: 1000m, method: "Online", email: email);

        var o = await Ok(f.Anonymous().PostAsJsonAsync(PayUrl(number, token), Card("4242 4242 4242 4242")));

        Assert.Equal("Paid", o.GetProperty("paymentStatus").GetString());
        Assert.Equal(0m, o.GetProperty("balanceDue").GetDecimal());
        var row = Assert.Single(await Rows(number));
        Assert.Equal(("Online", PaymentResult.Successful, PaymentKind.Payment), (row.Method, row.Result, row.Kind));
        Assert.Equal(o.GetProperty("total").GetDecimal(), row.Amount);
        Assert.Matches("^TEST-[0-9a-f]{12} card ••••4242$", row.Reference);
        Assert.DoesNotContain(Good, row.Reference + row.Note);
        Assert.Single(f.Mail.To(email), m => (m.Subject ?? "").StartsWith("We received"));
    }

    [Fact]
    public async Task Pay_DeclineCard_402_KeepsFailedRow_ThenRetryWorks()
    {
        var (number, token, _) = await NewOrder(f, method: "Online");
        var c = f.Anonymous();

        var res = await c.PostAsJsonAsync(PayUrl(number, token), Card(Declined));
        Assert.Equal(HttpStatusCode.PaymentRequired, res.StatusCode);
        Assert.Equal("payment_declined", (await res.Json()).GetProperty("code").GetString());
        Assert.Equal(PaymentStatus.Unpaid, (await OrderRow(f, number)).PaymentStatus);
        Assert.Equal(PaymentResult.Failed, Assert.Single(await Rows(number)).Result);

        var o = await Ok(c.PostAsJsonAsync(PayUrl(number, token), Card()));
        Assert.Equal("Paid", o.GetProperty("paymentStatus").GetString());
    }

    [Theory]
    [InlineData("4242", "12/39", "123", "Asha", "cardNumber")]
    [InlineData("4242abcd42424242", "12/39", "123", "Asha", "cardNumber")]
    [InlineData(Good, "13/30", "123", "Asha", "expiry")]
    [InlineData(Good, "1/30", "123", "Asha", "expiry")]
    [InlineData(Good, "01/20", "123", "Asha", "expiry")]
    [InlineData(Good, "12/39", "12", "Asha", "cvc")]
    [InlineData(Good, "12/39", "123", " ", "name")]
    public async Task Pay_Validation_400(string card, string expiry, string cvc, string name, string field)
    {
        var (number, token, _) = await NewOrder(f, method: "Online");
        var res = await f.Anonymous().PostAsJsonAsync(PayUrl(number, token), Card(card, expiry, cvc, name));
        await Expect(res, HttpStatusCode.BadRequest);
        Assert.True((await res.Json()).GetProperty("errors").TryGetProperty(field, out _), field);
        Assert.Empty(await Rows(number));
    }

    [Fact]
    public async Task Pay_WrongOrMissingToken_404()
    {
        var (number, _, _) = await NewOrder(f, method: "Online");
        var (_, other, _) = await NewOrder(f, method: "Online");
        var c = f.Anonymous();
        foreach (var url in new[] { PayUrl(number, other), $"/store/orders/{number}/pay", $"/store/orders/999999999/pay?token={other}" })
            await Expect(await c.PostAsJsonAsync(url, Card()), HttpStatusCode.NotFound);
        Assert.Empty(await Rows(number));
    }

    [Fact]
    public async Task Pay_NotOnline_409_not_online()
    {
        var (number, token, _) = await NewOrder(f, method: "COD");
        await AssertConflict(await f.Anonymous().PostAsJsonAsync(PayUrl(number, token), Card()), "not_online");
    }

    [Fact]
    public async Task Pay_Twice_409_already_paid()
    {
        var (number, token, _) = await NewOrder(f, method: "Online");
        var c = f.Anonymous();
        await Ok(c.PostAsJsonAsync(PayUrl(number, token), Card()));
        await AssertConflict(await c.PostAsJsonAsync(PayUrl(number, token), Card()), "already_paid");
        Assert.Single(await Rows(number));
    }

    [Fact]
    public async Task Pay_Cancelled_409_invalid_transition()
    {
        var (number, token, _) = await NewOrder(f, method: "Online");
        var c = f.Anonymous();
        await Ok(c.PostAsync($"/store/orders/{number}/cancel?token={Uri.EscapeDataString(token)}", null));
        await AssertConflict(await c.PostAsJsonAsync(PayUrl(number, token), Card()), "invalid_transition");
    }

    [Fact]
    public async Task MePay_Customer_Works_OtherCustomer_404()
    {
        var (c, email) = await NewCustomer(f);
        var (number, _, _) = await NewOrder(f, method: "Online", client: c, email: email);
        var (other, _) = await NewCustomer(f);

        await Expect(await other.PostAsJsonAsync($"/store/me/orders/{number}/pay", Card()), HttpStatusCode.NotFound);
        var o = await Ok(c.PostAsJsonAsync($"/store/me/orders/{number}/pay", Card()));
        Assert.Equal("Paid", o.GetProperty("paymentStatus").GetString());
        Assert.Equal(await f.UserIdAsync(email), Assert.Single(await Rows(number)).RecordedByUserId);
    }
}
