using System.Net;
using System.Net.Http.Json;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Tests.CartHelpers;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

/// <summary>Paying Online with the test card at checkout: the card is charged, then the order is created Pending and Paid.</summary>
[Collection("api")]
public class OnlinePaymentTests(ApiFactory f)
{
    private const string Good = "4242 4242 4242 4242";
    private const string Declined = "4000000000000002";

    private static object Card(string number = Good, string expiry = "12/39", string cvc = "123", string name = "Asha Rao") =>
        new { cardNumber = number, expiry, cvc, name };

    private static object OnlineBody(Guid variant, string email, object? card) =>
        new { lines = new[] { Line(variant) }, email, address = Addr(), paymentMethod = "Online", card };

    private Task<List<OrderPayment>> Rows(string number) =>
        Db(f, db => db.OrderPayments.AsNoTracking().Where(p => db.Orders.Any(o => o.Id == p.OrderId && o.Number == number)).ToListAsync());

    [Fact]
    public async Task PlaceOnline_ChargesCard_OrderPendingAndPaid_OneConfirmationEmail()
    {
        var v = await OneVariant(f, price: 1000m, stock: 10);
        var email = GuestEmail();

        var number = (await Place(f.Anonymous(), OnlineBody(v, email, Card()))).GetProperty("number").GetString()!;

        var o = await OrderRow(f, number);
        Assert.Equal((OrderStatus.Pending, PaymentStatus.Paid, o.Total), (o.Status, o.PaymentStatus, o.AmountPaid));
        var row = Assert.Single(await Rows(number));
        Assert.Equal(("Online", PaymentResult.Successful, o.Total), (row.Method, row.Result, row.Amount));
        Assert.Matches("^TEST-[0-9a-f]{12} card ••••4242$", row.Reference);
        Assert.DoesNotContain("4242424242424242", row.Reference + row.Note);
        var mail = Assert.Single(f.Mail.To(email));
        Assert.Contains($"order #{number} is confirmed", mail.Subject);
    }

    [Fact]
    public async Task PlaceOnline_DeclineCard_402_NoOrder_StockKept()
    {
        var v = await OneVariant(f, stock: 10);
        var email = GuestEmail();

        var res = await f.Anonymous().PostAsJsonAsync("/store/orders", OnlineBody(v, email, Card(Declined)));

        Assert.Equal(HttpStatusCode.PaymentRequired, res.StatusCode);
        Assert.Equal("payment_declined", (await res.Json()).GetProperty("code").GetString());
        Assert.False(await Db(f, db => db.Orders.AnyAsync(o => o.Email == email)));
        Assert.Equal(10, await Stock(f, v));
        Assert.Empty(f.Mail.To(email));
    }

    [Theory]
    [InlineData("4242", "12/39", "123", "Asha", "card.cardNumber")]
    [InlineData("4242abcd42424242", "12/39", "123", "Asha", "card.cardNumber")]
    [InlineData(Good, "13/30", "123", "Asha", "card.expiry")]
    [InlineData(Good, "1/30", "123", "Asha", "card.expiry")]
    [InlineData(Good, "01/20", "123", "Asha", "card.expiry")]
    [InlineData(Good, "12/39", "12", "Asha", "card.cvc")]
    [InlineData(Good, "12/39", "123", " ", "card.name")]
    public async Task PlaceOnline_BadCard_400(string card, string expiry, string cvc, string name, string field)
    {
        var v = await OneVariant(f, stock: 10);
        var res = await f.Anonymous().PostAsJsonAsync("/store/orders", OnlineBody(v, GuestEmail(), Card(card, expiry, cvc, name)));
        await Expect(res, HttpStatusCode.BadRequest);
        Assert.True((await res.Json()).GetProperty("errors").TryGetProperty(field, out _), field);
        Assert.Equal(10, await Stock(f, v));
    }

    [Fact]
    public async Task PlaceOnline_NoCard_400()
    {
        var v = await OneVariant(f, stock: 10);
        var res = await f.Anonymous().PostAsJsonAsync("/store/orders", OnlineBody(v, GuestEmail(), null));
        await Expect(res, HttpStatusCode.BadRequest);
        Assert.True((await res.Json()).GetProperty("errors").TryGetProperty("card", out _));
    }

    [Fact]
    public async Task PlaceCod_IgnoresCard_NoPayment()
    {
        var v = await OneVariant(f, stock: 10);
        var body = new { lines = new[] { Line(v) }, email = GuestEmail(), address = Addr(), paymentMethod = "COD", card = Card() };
        var number = (await Place(f.Anonymous(), body)).GetProperty("number").GetString()!;
        Assert.Equal(PaymentStatus.Unpaid, (await OrderRow(f, number)).PaymentStatus);
        Assert.Empty(await Rows(number));
    }

    [Fact]
    public async Task CartCheckout_Online_PaysThenConverts_DeclineKeepsCartActive()
    {
        var v = await OneVariant(f, price: 250m, stock: 5);
        var (id, token, url) = await NewCart(f);
        var g = Guest(f, token);
        await Expect(await SetLine(g, url, v, 2), HttpStatusCode.OK);
        var body = (string card) => new { email = GuestEmail(), address = Addr(), paymentMethod = "Online", card = Card(card) };

        var declined = await g.PostAsJsonAsync($"{url}/checkout", body(Declined));
        Assert.Equal(HttpStatusCode.PaymentRequired, declined.StatusCode);
        Assert.Equal(CartStatus.Active, (await CartRow(f, id)).Status);
        Assert.Equal(5, await Stock(f, v));

        var res = await g.PostAsJsonAsync($"{url}/checkout", body(Good));
        await Expect(res, HttpStatusCode.Created);
        var number = (await res.Json()).GetProperty("number").GetString()!;
        Assert.Equal(CartStatus.Converted, (await CartRow(f, id)).Status);
        Assert.Equal(PaymentStatus.Paid, (await OrderRow(f, number)).PaymentStatus);
    }
}
