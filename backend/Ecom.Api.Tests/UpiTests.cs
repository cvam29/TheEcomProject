using System.Globalization;
using System.Net;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Orders;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

public class UpiLinkTests
{
    private static readonly StoreOptions Store = new() { UpiId = "demostore@okhdfcbank", UpiPayee = "Demo Store" };

    private static Order Upi(decimal total = 2198m, decimal paid = 0m, OrderStatus status = OrderStatus.Confirmed, string method = "UPI") =>
        new() { Number = "1042", PaymentMethod = method, Total = total, AmountPaid = paid, Status = status };

    [Fact]
    public void UpiLink_Format()
    {
        Assert.Equal("upi://pay?pa=demostore@okhdfcbank&pn=Demo%20Store&am=2198.00&cu=INR&tn=Order%201042", UpiLink.For(Upi(), Store));
        var culture = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("de-DE"); // decimal comma must not leak in
            Assert.Equal("upi://pay?pa=demostore@okhdfcbank&pn=Demo%20Store&am=1234.50&cu=INR&tn=Order%201042",
                UpiLink.For(Upi(total: 3198m, paid: 1963.5m), Store));
        }
        finally { CultureInfo.CurrentCulture = culture; }
        var odd = new StoreOptions { UpiId = "a.b@ybl", UpiPayee = "Rao & Sons" };
        Assert.Equal("upi://pay?pa=a.b@ybl&pn=Rao%20%26%20Sons&am=2198.00&cu=INR&tn=Order%201042", UpiLink.For(Upi(), odd));
    }

    [Fact]
    public void UpiLink_OnlyWhenUpiAndDue()
    {
        Assert.NotNull(UpiLink.Of(Upi(), Store));
        Assert.Contains("am=198.00", UpiLink.Of(Upi(paid: 2000m), Store)); // part-paid asks only for the rest
        Assert.Null(UpiLink.Of(Upi(method: "COD"), Store));
        Assert.Null(UpiLink.Of(Upi(paid: 2198m), Store));
        Assert.Null(UpiLink.Of(Upi(status: OrderStatus.Cancelled), Store));
        Assert.Null(UpiLink.Of(Upi(), new StoreOptions { UpiPayee = "No id" })); // UPI chosen but the store has no UPI id configured
    }
}

[Collection("api")]
public class UpiTests(ApiFactory f)
{
    [Fact]
    public async Task UpiLink_OnlyWhenUpiAndDue_InApi()
    {
        var (n, token, _) = await Mgmt.NewOrder(f, price: 2198m, method: "UPI");
        var guest = await (await f.Anonymous().GetAsync($"/store/orders/{n}?token={Uri.EscapeDataString(token)}")).Json();
        Assert.Equal($"upi://pay?pa=demostore@okhdfcbank&pn=Demo%20Store&am=2198.00&cu=INR&tn=Order%20{n}", guest.Str("upiLink"));

        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await Mgmt.Pay(c, n, 1000m, method: "UPI"), HttpStatusCode.Created);
        Assert.Contains("am=1198.00", (await Mgmt.Detail(c, n)).Str("upiLink"));
        await Mgmt.Is(await Mgmt.Pay(c, n, 1198m, method: "UPI"), HttpStatusCode.Created);
        Assert.Null((await Mgmt.Detail(c, n)).Str("upiLink"));

        var (cod, codToken, _) = await Mgmt.NewOrder(f, method: "COD");
        Assert.Null((await Mgmt.Detail(c, cod)).Str("upiLink"));
        Assert.Null((await (await f.Anonymous().GetAsync($"/store/orders/{cod}?token={Uri.EscapeDataString(codToken)}")).Json()).Str("upiLink"));

        var (cust, email) = await NewCustomer(f);
        var (mine, _, _) = await Mgmt.NewOrder(f, method: "UPI", client: cust, email: email);
        Assert.NotNull((await (await cust.GetAsync($"/store/me/orders/{mine}")).Json()).Str("upiLink"));
    }

    [Fact]
    public async Task UpiQr_ReturnsSvg()
    {
        var (n, token, _) = await Mgmt.NewOrder(f, method: "UPI");
        var c = await Mgmt.Owner(f);
        foreach (var res in new[]
                 {
                     await c.GetAsync($"/admin/orders/{n}/upi-qr.svg"),
                     await f.Anonymous().GetAsync($"/store/orders/{n}/upi-qr.svg?token={Uri.EscapeDataString(token)}"),
                 })
        {
            await Mgmt.Is(res, HttpStatusCode.OK);
            Assert.Equal("image/svg+xml", res.Content.Headers.ContentType?.MediaType);
            var svg = await res.Content.ReadAsStringAsync();
            Assert.Contains("<svg", svg);
            Assert.Contains("</svg>", svg);
        }
        var (cust, email) = await NewCustomer(f);
        var (mine, _, _) = await Mgmt.NewOrder(f, method: "UPI", client: cust, email: email);
        await Mgmt.Is(await cust.GetAsync($"/store/me/orders/{mine}/upi-qr.svg"), HttpStatusCode.OK);
        await Mgmt.Is(await cust.GetAsync($"/store/me/orders/{n}/upi-qr.svg"), HttpStatusCode.NotFound); // not theirs

        var (cod, codToken, _) = await Mgmt.NewOrder(f, method: "COD");
        await Mgmt.Is(await c.GetAsync($"/admin/orders/{cod}/upi-qr.svg"), HttpStatusCode.NotFound);
        await Mgmt.Is(await f.Anonymous().GetAsync($"/store/orders/{cod}/upi-qr.svg?token={Uri.EscapeDataString(codToken)}"), HttpStatusCode.NotFound);
        var viewer = await UserWith(f, Ecom.Api.Auth.Permissions.OrdersView);
        await Mgmt.Is(await viewer.GetAsync($"/admin/orders/{n}/upi-qr.svg"), HttpStatusCode.OK);
    }

    [Fact]
    public async Task GuestUpiQr_WrongToken_404()
    {
        var (n, token, _) = await Mgmt.NewOrder(f, method: "UPI");
        var (_, other, _) = await Mgmt.NewOrder(f, method: "UPI");
        var a = f.Anonymous();
        await Mgmt.Is(await a.GetAsync($"/store/orders/{n}/upi-qr.svg?token={Uri.EscapeDataString(token)}"), HttpStatusCode.OK);
        foreach (var url in new[]
                 {
                     $"/store/orders/{n}/upi-qr.svg?token={Uri.EscapeDataString(other)}", $"/store/orders/{n}/upi-qr.svg",
                     $"/store/orders/{n}/upi-qr.svg?token=", $"/store/orders/999999999/upi-qr.svg?token={Uri.EscapeDataString(token)}",
                 })
            await Mgmt.Is(await a.GetAsync(url), HttpStatusCode.NotFound);
    }
}
