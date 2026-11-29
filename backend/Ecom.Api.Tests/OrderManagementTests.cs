using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

/// <summary>Shared by the M8 tests: place an order, then act on it through /admin/orders/{number}.</summary>
internal static class Mgmt
{
    public static async Task<(string Number, string Token, Guid Variant)> NewOrder(ApiFactory f, decimal price = 1000m, int qty = 1, int stock = 10,
        string method = "COD", string state = "29", HttpClient? client = null, string? email = null)
    {
        var v = await OneVariant(f, price: price, stock: stock);
        var o = await Place(client ?? f.Anonymous(), Body([Line(v, qty)], email: email, paymentMethod: method, state: state));
        return (o.GetProperty("number").GetString()!, o.GetProperty("accessToken").GetString()!, v);
    }

    public static Task<HttpClient> Owner(ApiFactory f) => f.ClientAs("owner@demo.local");

    public static async Task<JsonElement> Detail(HttpClient c, string number)
    {
        var res = await c.GetAsync($"/admin/orders/{number}");
        await Is(res, HttpStatusCode.OK);
        return await res.Json();
    }

    public static Task<HttpResponseMessage> Pay(HttpClient c, string number, decimal amount, string result = "Successful", string method = "BankTransfer",
        string? reference = null) =>
        c.PostAsJsonAsync($"/admin/orders/{number}/payments", new { method, amount, result, reference, note = (string?)null });

    public static Task<HttpResponseMessage> Refund(HttpClient c, string number, decimal amount, string method = "BankTransfer") =>
        c.PostAsJsonAsync($"/admin/orders/{number}/refunds", new { amount, method, reference = "RF-1", note = "Customer asked" });

    public static Task<HttpResponseMessage> SetStatus(HttpClient c, string number, string status, string? note = null) =>
        c.PatchAsJsonAsync($"/admin/orders/{number}/status", new { status, note });

    public static Task<HttpResponseMessage> Cancel(HttpClient c, string number, object? refund = null) =>
        c.PostAsJsonAsync($"/admin/orders/{number}/cancel", new { note = "Customer changed their mind", refund });

    public static async Task Is(HttpResponseMessage res, HttpStatusCode code) =>
        Assert.True(res.StatusCode == code, $"Expected {code}, got {(int)res.StatusCode} {res.StatusCode}: {await res.Content.ReadAsStringAsync()}");

    public static decimal Dec(this JsonElement e, string name) => e.GetProperty(name).GetDecimal();
    public static string? Str(this JsonElement e, string name) => e.TryGetProperty(name, out var p) && p.ValueKind != JsonValueKind.Null ? p.GetString() : null;

    public static async Task Ship(HttpClient c, string number)
    {
        await Is(await SetStatus(c, number, "Confirmed"), HttpStatusCode.OK);
        await Is(await SetStatus(c, number, "Shipped"), HttpStatusCode.OK);
    }

    public static Task<int> PaymentRows(ApiFactory f, string number) =>
        Db(f, db => db.OrderPayments.CountAsync(p => db.Orders.Any(o => o.Id == p.OrderId && o.Number == number)));
}

[Collection("api")]
public class OrderManagementTests(ApiFactory f)
{
    [Fact]
    public async Task RecordPayment_Partial_ThenFull()
    {
        var (n, _, _) = await Mgmt.NewOrder(f, price: 650_000m, stock: 1);
        var c = await Mgmt.Owner(f);
        var res = await Mgmt.Pay(c, n, 50_000m, reference: "NEFT-DEPOSIT");
        await Mgmt.Is(res, HttpStatusCode.Created);
        var d = await res.Json();
        Assert.Equal("PartiallyPaid", d.Str("paymentStatus"));
        Assert.Equal(50_000m, d.Dec("amountPaid"));
        Assert.Equal(600_000m, d.Dec("balanceDue"));
        Assert.Equal(50_000m, d.Dec("held"));

        await Mgmt.Is(await Mgmt.Pay(c, n, 600_000m), HttpStatusCode.Created);
        d = await Mgmt.Detail(c, n);
        Assert.Equal("Paid", d.Str("paymentStatus"));
        Assert.Equal(650_000m, d.Dec("amountPaid"));
        Assert.Equal(0m, d.Dec("balanceDue"));
        var pays = d.GetProperty("payments").EnumerateArray().ToList();
        Assert.Equal(2, pays.Count);
        Assert.Equal(600_000m, pays[0].Dec("amount")); // newest first
        Assert.Equal("NEFT-DEPOSIT", pays[1].Str("reference"));
        Assert.Equal("Payment", pays[1].Str("kind"));
        Assert.Equal("owner@demo.local", pays[1].Str("recordedByEmail"));
        Assert.Contains(d.GetProperty("events").EnumerateArray(), e => e.Str("kind") == "Payment");
    }

    [Fact]
    public async Task RecordPayment_Failed_KeptButNotCounted()
    {
        var (n, _, _) = await Mgmt.NewOrder(f, price: 1000m);
        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await Mgmt.Pay(c, n, 1000m, result: "Failed", method: "UPI", reference: "Not received"), HttpStatusCode.Created);
        await Mgmt.Is(await Mgmt.Pay(c, n, 5000m, result: "Failed"), HttpStatusCode.Created); // failed attempts are accepted even above the balance
        var d = await Mgmt.Detail(c, n);
        Assert.Equal(2, d.GetProperty("payments").GetArrayLength());
        Assert.All(d.GetProperty("payments").EnumerateArray(), p => Assert.Equal("Failed", p.Str("result")));
        Assert.Equal(0m, d.Dec("amountPaid"));
        Assert.Equal("Unpaid", d.Str("paymentStatus"));
        Assert.Equal(1000m, d.Dec("balanceDue"));
    }

    [Fact]
    public async Task RecordPayment_OverBalance_409()
    {
        var (n, _, _) = await Mgmt.NewOrder(f, price: 1000m);
        var c = await Mgmt.Owner(f);
        await AssertConflict(await Mgmt.Pay(c, n, 1000.01m), "over_balance");
        await Mgmt.Is(await Mgmt.Pay(c, n, 400m), HttpStatusCode.Created);
        await AssertConflict(await Mgmt.Pay(c, n, 600.01m), "over_balance");
        Assert.Equal(400m, (await Mgmt.Detail(c, n)).Dec("amountPaid"));
    }

    [Fact]
    public async Task RecordPayment_Invalid_400()
    {
        var (n, _, _) = await Mgmt.NewOrder(f);
        var c = await Mgmt.Owner(f);
        foreach (var body in new object[]
                 {
                     new { method = "UPI", amount = 0m, result = "Successful" }, new { method = "UPI", amount = -5m, result = "Successful" },
                     new { method = "UPI", amount = 1.005m, result = "Successful" }, new { method = "", amount = 10m, result = "Successful" },
                     new { method = "UPI", amount = 10m, result = (string?)null },
                 })
            await Mgmt.Is(await c.PostAsJsonAsync($"/admin/orders/{n}/payments", body), HttpStatusCode.BadRequest);
        await Mgmt.Is(await c.PostAsJsonAsync("/admin/orders/999999999/payments", new { method = "UPI", amount = 1m, result = "Successful" }), HttpStatusCode.NotFound);
        Assert.Equal(0, await Mgmt.PaymentRows(f, n));
    }

    [Fact]
    public async Task Refund_DoesNotCreateBalanceDue()
    {
        var (n, token, _) = await Mgmt.NewOrder(f, price: 1000m, method: "UPI");
        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await Mgmt.Pay(c, n, 1000m, method: "UPI", reference: "UTR123"), HttpStatusCode.Created);
        var res = await Mgmt.Refund(c, n, 300m, method: "UPI");
        await Mgmt.Is(res, HttpStatusCode.Created);
        var d = await res.Json();
        Assert.Equal(0m, d.Dec("balanceDue"));
        Assert.Equal("PartiallyRefunded", d.Str("paymentStatus"));
        Assert.Equal(300m, d.Dec("amountRefunded"));
        Assert.Equal(700m, d.Dec("held"));
        Assert.Null(d.Str("upiLink"));
        var store = await (await f.Anonymous().GetAsync($"/store/orders/{n}?token={Uri.EscapeDataString(token)}")).Json();
        Assert.Equal(0m, store.Dec("balanceDue"));
        Assert.Null(store.Str("upiLink"));
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync($"/admin/orders/{n}/upi-qr.svg")).StatusCode);
        var refund = d.GetProperty("payments").EnumerateArray().First();
        Assert.Equal("Refund", refund.Str("kind"));
        Assert.Equal("Successful", refund.Str("result"));
        Assert.Contains(d.GetProperty("events").EnumerateArray(), e => e.Str("kind") == "Refund");
        // and a further payment is refused: nothing is due
        await AssertConflict(await Mgmt.Pay(c, n, 300m), "over_balance");
    }

    [Fact]
    public async Task Refund_OverHeld_409_over_refund()
    {
        var (n, _, _) = await Mgmt.NewOrder(f, price: 1000m);
        var c = await Mgmt.Owner(f);
        await AssertConflict(await Mgmt.Refund(c, n, 1m), "over_refund");
        await Mgmt.Is(await Mgmt.Pay(c, n, 500m), HttpStatusCode.Created);
        await AssertConflict(await Mgmt.Refund(c, n, 500.01m), "over_refund");
        await Mgmt.Is(await Mgmt.Refund(c, n, 200m), HttpStatusCode.Created);
        await AssertConflict(await Mgmt.Refund(c, n, 300.01m), "over_refund");
        await Mgmt.Is(await Mgmt.Refund(c, n, 300m), HttpStatusCode.Created);
        var d = await Mgmt.Detail(c, n);
        Assert.Equal("Refunded", d.Str("paymentStatus"));
        Assert.Equal(0m, d.Dec("held"));
        Assert.Equal(500m, d.Dec("balanceDue")); // refunds never add to the balance
    }

    [Fact]
    public async Task Status_Lifecycle_AddsEvents_AndInvalid_409()
    {
        var (n, _, _) = await Mgmt.NewOrder(f);
        var c = await Mgmt.Owner(f);
        await AssertConflict(await Mgmt.SetStatus(c, n, "Delivered"), "invalid_transition");
        await AssertConflict(await Mgmt.SetStatus(c, n, "Pending"), "invalid_transition");
        var res = await Mgmt.SetStatus(c, n, "Confirmed", note: "Called the customer");
        await Mgmt.Is(res, HttpStatusCode.OK);
        var d = await res.Json();
        Assert.Equal("Confirmed", d.Str("status"));
        Assert.Equal(["Shipped", "Cancelled"], d.GetProperty("nextStatuses").EnumerateArray().Select(x => x.GetString()!).ToArray());
        await Mgmt.Is(await Mgmt.SetStatus(c, n, "Shipped"), HttpStatusCode.OK);
        await Mgmt.Is(await Mgmt.SetStatus(c, n, "Delivered"), HttpStatusCode.OK);
        d = await Mgmt.Detail(c, n);
        Assert.Equal("Delivered", d.Str("status"));
        Assert.Empty(d.GetProperty("nextStatuses").EnumerateArray());
        var texts = d.GetProperty("events").EnumerateArray().Where(e => e.Str("kind") == "Status").Select(e => e.Str("text")!).ToList();
        Assert.Equal(4, texts.Count); // newest first: delivered, shipped, confirmed, placed
        Assert.Contains("Delivered", texts[0]);
        Assert.Contains("Shipped", texts[1]);
        Assert.Contains("Called the customer", texts[2]);
        Assert.Equal("Order placed", texts[3]);
        await Mgmt.Is(await Mgmt.SetStatus(c, n, "Bogus"), HttpStatusCode.BadRequest);
        await Mgmt.Is(await c.PatchAsJsonAsync($"/admin/orders/{n}/status", new { note = "x" }), HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Cancel_Pending_Restocks()
    {
        var (n, _, v) = await Mgmt.NewOrder(f, qty: 2, stock: 5);
        Assert.Equal(3, await Stock(f, v));
        var c = await Mgmt.Owner(f);
        var res = await Mgmt.SetStatus(c, n, "Cancelled");
        await Mgmt.Is(res, HttpStatusCode.OK);
        Assert.Equal("Cancelled", (await res.Json()).Str("status"));
        Assert.Equal(5, await Stock(f, v));

        // POST cancel on another unpaid order does the same, and records no refund
        var (n2, _, v2) = await Mgmt.NewOrder(f, qty: 1, stock: 1);
        Assert.Equal(0, await Stock(f, v2));
        await Mgmt.Is(await Mgmt.Cancel(c, n2, refund: new { method = "Cash" }), HttpStatusCode.OK);
        Assert.Equal(1, await Stock(f, v2));
        Assert.Equal(0, await Mgmt.PaymentRows(f, n2));
    }

    [Fact]
    public async Task Cancel_WithMoneyHeld_409_money_held()
    {
        var (n, _, v) = await Mgmt.NewOrder(f, qty: 2, stock: 5);
        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await Mgmt.Pay(c, n, 300m), HttpStatusCode.Created);
        await AssertConflict(await Mgmt.SetStatus(c, n, "Cancelled"), "money_held");
        await AssertConflict(await Mgmt.Cancel(c, n), "money_held");
        var d = await Mgmt.Detail(c, n);
        Assert.Equal("Pending", d.Str("status"));
        Assert.Equal(300m, d.Dec("held"));
        Assert.Equal(3, await Stock(f, v));
        // once the money is refunded separately, a plain cancel works
        await Mgmt.Is(await Mgmt.Refund(c, n, 300m), HttpStatusCode.Created);
        await Mgmt.Is(await Mgmt.SetStatus(c, n, "Cancelled"), HttpStatusCode.OK);
        Assert.Equal(5, await Stock(f, v));
    }

    [Fact]
    public async Task CancelWithRefund_RefundsAndRestocks()
    {
        var (n, _, v) = await Mgmt.NewOrder(f, price: 650_000m, stock: 1);
        Assert.Equal(0, await Stock(f, v));
        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await Mgmt.SetStatus(c, n, "Confirmed"), HttpStatusCode.OK);
        await Mgmt.Is(await Mgmt.Pay(c, n, 50_000m, reference: "DEPOSIT"), HttpStatusCode.Created);
        var res = await Mgmt.Cancel(c, n, refund: new { method = "BankTransfer", reference = "NEFT-BACK" });
        await Mgmt.Is(res, HttpStatusCode.OK);
        var d = await res.Json();
        Assert.Equal("Cancelled", d.Str("status"));
        Assert.Equal("Refunded", d.Str("paymentStatus"));
        Assert.Equal(50_000m, d.Dec("amountRefunded"));
        Assert.Equal(0m, d.Dec("held"));
        Assert.Equal(0m, d.Dec("balanceDue"));
        var refund = d.GetProperty("payments").EnumerateArray().First();
        Assert.Equal("Refund", refund.Str("kind"));
        Assert.Equal(50_000m, refund.Dec("amount"));
        Assert.Equal("NEFT-BACK", refund.Str("reference"));
        Assert.Equal(1, await Stock(f, v));
        var kinds = d.GetProperty("events").EnumerateArray().Select(e => e.Str("kind")!).Take(2).ToArray();
        Assert.Equal(["Status", "Refund"], kinds); // newest first: the cancellation, then the refund before it
    }

    [Fact]
    public async Task CancelWithRefund_StaleExpectedHeld_409_NothingChanges()
    {
        var (n, _, v) = await Mgmt.NewOrder(f, price: 1_000m, stock: 1);
        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await Mgmt.Pay(c, n, 200m), HttpStatusCode.Created);
        // the page showed 200 held; a second payment lands before the staff member confirms
        await Mgmt.Is(await Mgmt.Pay(c, n, 300m), HttpStatusCode.Created);
        await AssertConflict(await Mgmt.Cancel(c, n, refund: new { method = "BankTransfer", expectedHeld = 200m }), "concurrency");
        var d = await Mgmt.Detail(c, n);
        Assert.NotEqual("Cancelled", d.Str("status"));
        Assert.Equal(500m, d.Dec("held"));
        Assert.Equal(0, await Stock(f, v));
        await Mgmt.Is(await Mgmt.Cancel(c, n, refund: new { method = "BankTransfer", expectedHeld = 500m }), HttpStatusCode.OK);
    }

    [Fact]
    public async Task Cancel_Twice_409_RestocksOnce()
    {
        var (n, _, v) = await Mgmt.NewOrder(f, qty: 2, stock: 5);
        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await Mgmt.Cancel(c, n), HttpStatusCode.OK);
        await AssertConflict(await Mgmt.Cancel(c, n), "invalid_transition");
        await AssertConflict(await Mgmt.SetStatus(c, n, "Cancelled"), "invalid_transition");
        Assert.Equal(5, await Stock(f, v));

        // racing cancels also restock once
        var (n2, _, v2) = await Mgmt.NewOrder(f, qty: 2, stock: 5);
        var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => Mgmt.Cancel(c, n2)));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.OK);
        Assert.All(results.Where(r => r.StatusCode != HttpStatusCode.OK), r => Assert.Equal(HttpStatusCode.Conflict, r.StatusCode));
        Assert.Equal(5, await Stock(f, v2));
    }

    [Fact]
    public async Task Cancel_Shipped_409()
    {
        var (n, _, v) = await Mgmt.NewOrder(f, qty: 2, stock: 5);
        var c = await Mgmt.Owner(f);
        await Mgmt.Ship(c, n);
        await AssertConflict(await Mgmt.Cancel(c, n), "invalid_transition");
        await AssertConflict(await Mgmt.SetStatus(c, n, "Cancelled"), "invalid_transition");
        Assert.Equal(3, await Stock(f, v));
        Assert.Equal("Shipped", (await Mgmt.Detail(c, n)).Str("status"));
    }

    [Fact]
    public async Task ShippingAddress_ChangeState_RecomputesTaxSplit_AndAddsEvent()
    {
        var (n, _, _) = await Mgmt.NewOrder(f, price: 1180m, state: "29");
        var c = await Mgmt.Owner(f);
        var before = await Mgmt.Detail(c, n);
        Assert.Equal(90m, before.GetProperty("tax").Dec("cgstTotal"));
        Assert.Equal(0m, before.GetProperty("tax").Dec("igstTotal"));

        var addr = new { fullName = "Ravi Kumar", phone = "9876500000", line1 = "5 Marine Drive", line2 = (string?)null, city = "Mumbai", stateCode = "27", pincode = "400001" };
        var res = await c.PutAsJsonAsync($"/admin/orders/{n}/shipping-address", new { address = addr });
        await Mgmt.Is(res, HttpStatusCode.OK);
        var d = await res.Json();
        Assert.Equal("27", d.Str("placeOfSupply"));
        Assert.Equal("Mumbai", d.GetProperty("shippingAddress").Str("city"));
        var tax = d.GetProperty("tax");
        Assert.Equal(0m, tax.Dec("cgstTotal"));
        Assert.Equal(0m, tax.Dec("sgstTotal"));
        Assert.Equal(180m, tax.Dec("igstTotal"));
        Assert.Equal(1000m, tax.Dec("taxableTotal"));
        Assert.Equal(1180m, d.Dec("total"));
        var line = d.GetProperty("lines")[0];
        Assert.Equal(180m, line.Dec("igst"));
        Assert.Equal(0m, line.Dec("cgst"));
        var ev = d.GetProperty("events")[0];
        Assert.Equal("Address", ev.Str("kind"));
        Assert.Equal("Delivery address changed (state 29 → 27; tax split changed)", ev.Str("text"));
        Assert.Equal("owner@demo.local", ev.Str("byEmail"));

        // same state again: the split is unchanged
        res = await c.PutAsJsonAsync($"/admin/orders/{n}/shipping-address", new { address = addr with { city = "Pune" } });
        await Mgmt.Is(res, HttpStatusCode.OK);
        Assert.Equal("Delivery address changed (state 27 → 27; tax split unchanged)", (await res.Json()).GetProperty("events")[0].Str("text"));

        var row = await OrderRow(f, n);
        Assert.Equal(row.Total, row.TaxableTotal + row.CgstTotal + row.SgstTotal + row.IgstTotal);
        await Mgmt.Is(await c.PutAsJsonAsync($"/admin/orders/{n}/shipping-address", new { address = addr with { stateCode = "99" } }), HttpStatusCode.BadRequest);
        await Mgmt.Is(await c.PutAsJsonAsync($"/admin/orders/{n}/shipping-address", new { }), HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task ShippingAddress_SavedAddressId_MustBeTheCustomers()
    {
        var (cust, email) = await NewCustomer(f);
        var saved = await (await cust.PostAsJsonAsync("/store/me/addresses", new
        {
            label = "Office", fullName = "Asha Rao", phone = "9876543210", line1 = "Tech Park", city = "Chennai", stateCode = "33", pincode = "600004",
        })).Json();
        var addressId = saved.GetProperty("id").GetGuid();
        var (n, _, _) = await Mgmt.NewOrder(f, client: cust, email: email);
        var c = await Mgmt.Owner(f);
        var d = await Mgmt.Detail(c, n);
        Assert.Equal(addressId, d.GetProperty("savedAddresses")[0].GetProperty("id").GetGuid());
        Assert.Equal(email, d.GetProperty("customer").Str("email"));

        var res = await c.PutAsJsonAsync($"/admin/orders/{n}/shipping-address", new { addressId });
        await Mgmt.Is(res, HttpStatusCode.OK);
        Assert.Equal("33", (await res.Json()).Str("placeOfSupply"));

        var (guest, _, _) = await Mgmt.NewOrder(f);
        await Mgmt.Is(await c.PutAsJsonAsync($"/admin/orders/{guest}/shipping-address", new { addressId }), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task AdminDetail_OrdersViewOnly_NoSavedAddresses()
    {
        var (cust, email) = await NewCustomer(f);
        await Mgmt.Is(await cust.PostAsJsonAsync("/store/me/addresses", new
        {
            label = "Home", fullName = "Asha Rao", phone = "9876543210", line1 = "1 Lake Road", city = "Bengaluru", stateCode = "29", pincode = "560001",
        }), HttpStatusCode.Created);
        var (n, _, _) = await Mgmt.NewOrder(f, client: cust, email: email);
        Assert.Equal(0, (await Mgmt.Detail(await UserWith(f, "orders.view"), n)).GetProperty("savedAddresses").GetArrayLength());
        Assert.Equal(1, (await Mgmt.Detail(await UserWith(f, "orders.view", "customers.view"), n)).GetProperty("savedAddresses").GetArrayLength());
        Assert.Equal(1, (await Mgmt.Detail(await UserWith(f, "orders.manage"), n)).GetProperty("savedAddresses").GetArrayLength());
    }

    [Fact]
    public async Task ShippingAddress_AfterShipped_409()
    {
        var (n, _, _) = await Mgmt.NewOrder(f);
        var c = await Mgmt.Owner(f);
        await Mgmt.Ship(c, n);
        await AssertConflict(await c.PutAsJsonAsync($"/admin/orders/{n}/shipping-address", new { address = Addr("27") }), "invalid_transition");
        Assert.Equal("29", (await Mgmt.Detail(c, n)).Str("placeOfSupply"));
    }

    [Fact]
    public async Task Payment_OnCancelledOrder_409()
    {
        var (n, _, _) = await Mgmt.NewOrder(f);
        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await Mgmt.Cancel(c, n), HttpStatusCode.OK);
        await AssertConflict(await Mgmt.Pay(c, n, 100m), "invalid_transition");
        await AssertConflict(await Mgmt.Pay(c, n, 100m, result: "Failed"), "invalid_transition");
        Assert.Empty((await Mgmt.Detail(c, n)).GetProperty("payments").EnumerateArray());
    }

    [Fact]
    public async Task CancelledOrder_NoUpiLink()
    {
        var (n, token, _) = await Mgmt.NewOrder(f, method: "UPI");
        var c = await Mgmt.Owner(f);
        Assert.NotNull((await Mgmt.Detail(c, n)).Str("upiLink"));
        await Mgmt.Is(await Mgmt.Cancel(c, n), HttpStatusCode.OK);
        var d = await Mgmt.Detail(c, n);
        Assert.Null(d.Str("upiLink"));
        Assert.Equal(0m, d.Dec("balanceDue"));
        Assert.Null((await (await f.Anonymous().GetAsync($"/store/orders/{n}?token={Uri.EscapeDataString(token)}")).Json()).Str("upiLink"));
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync($"/admin/orders/{n}/upi-qr.svg")).StatusCode);
    }

    [Fact]
    public async Task ConcurrentPayments_OneWins_NoOverpayment()
    {
        var (n, _, _) = await Mgmt.NewOrder(f, price: 1000m);
        var c = await Mgmt.Owner(f);
        var results = await Task.WhenAll(Mgmt.Pay(c, n, 1000m), Mgmt.Pay(c, n, 1000m));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.Created);
        var loser = results.Single(r => r.StatusCode != HttpStatusCode.Created);
        Assert.Equal(HttpStatusCode.Conflict, loser.StatusCode);
        Assert.Contains((await loser.Json()).Str("code"), new[] { "concurrency", "over_balance" });
        Assert.Equal(1000m, (await OrderRow(f, n)).AmountPaid);
        Assert.Equal(1, await Mgmt.PaymentRows(f, n));
    }

    [Fact]
    public async Task Notes_AreAppendOnlyEvents()
    {
        var (n, _, _) = await Mgmt.NewOrder(f);
        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await c.PostAsJsonAsync($"/admin/orders/{n}/notes", new { text = "Deliver after 6 pm" }), HttpStatusCode.Created);
        var res = await c.PostAsJsonAsync($"/admin/orders/{n}/notes", new { text = "Customer called again" });
        await Mgmt.Is(res, HttpStatusCode.Created);
        var events = (await res.Json()).GetProperty("events").EnumerateArray().ToList();
        Assert.Equal(["Customer called again", "Deliver after 6 pm", "Order placed"], events.Select(e => e.Str("text")!).ToArray());
        Assert.Equal("Note", events[0].Str("kind"));
        Assert.Equal("owner@demo.local", events[0].Str("byEmail"));
        var id = events[0].GetProperty("id").GetGuid();
        Assert.True((await c.PutAsJsonAsync($"/admin/orders/{n}/notes/{id}", new { text = "edited" })).StatusCode is HttpStatusCode.NotFound or HttpStatusCode.MethodNotAllowed);
        Assert.True((await c.DeleteAsync($"/admin/orders/{n}/notes/{id}")).StatusCode is HttpStatusCode.NotFound or HttpStatusCode.MethodNotAllowed);
        await Mgmt.Is(await c.PostAsJsonAsync($"/admin/orders/{n}/notes", new { text = "  " }), HttpStatusCode.BadRequest);
        await Mgmt.Is(await c.PostAsJsonAsync($"/admin/orders/{n}/notes", new { text = new string('x', 2001) }), HttpStatusCode.BadRequest);
        Assert.Equal(3, (await Mgmt.Detail(c, n)).GetProperty("events").GetArrayLength());
    }

    [Fact]
    public async Task Staff_CanRecordPayment()
    {
        var (n, _, _) = await Mgmt.NewOrder(f);
        var staff = await f.ClientAs("staff@demo.local");
        await Mgmt.Is(await Mgmt.Pay(staff, n, 100m), HttpStatusCode.Created);
        await Mgmt.Is(await Mgmt.SetStatus(staff, n, "Confirmed"), HttpStatusCode.OK);
        Assert.Equal("staff@demo.local", (await Mgmt.Detail(staff, n)).GetProperty("payments")[0].Str("recordedByEmail"));
    }

    [Fact]
    public async Task Permissions_ViewOnly_403_Customer_403()
    {
        var (n, _, _) = await Mgmt.NewOrder(f);
        var viewer = await UserWith(f, Ecom.Api.Auth.Permissions.OrdersView);
        await Mgmt.Is(await viewer.GetAsync($"/admin/orders/{n}"), HttpStatusCode.OK);
        await Mgmt.Is(await Mgmt.Pay(viewer, n, 1m), HttpStatusCode.Forbidden);
        await Mgmt.Is(await Mgmt.Refund(viewer, n, 1m), HttpStatusCode.Forbidden);
        await Mgmt.Is(await Mgmt.SetStatus(viewer, n, "Confirmed"), HttpStatusCode.Forbidden);
        await Mgmt.Is(await Mgmt.Cancel(viewer, n), HttpStatusCode.Forbidden);
        await Mgmt.Is(await viewer.PostAsJsonAsync($"/admin/orders/{n}/notes", new { text = "hi" }), HttpStatusCode.Forbidden);
        await Mgmt.Is(await viewer.PutAsJsonAsync($"/admin/orders/{n}/shipping-address", new { address = Addr("27") }), HttpStatusCode.Forbidden);
        var products = await UserWith(f, Ecom.Api.Auth.Permissions.ProductsView);
        await Mgmt.Is(await products.GetAsync($"/admin/orders/{n}"), HttpStatusCode.Forbidden);
        var customer = await f.ClientAs("customer@demo.local");
        await Mgmt.Is(await customer.GetAsync($"/admin/orders/{n}"), HttpStatusCode.Forbidden);
        await Mgmt.Is(await (await Mgmt.Owner(f)).GetAsync("/admin/orders/999999999"), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task StoreStates_ListsGstStateCodes()
    {
        var res = await f.Anonymous().GetAsync("/store/states");
        await Mgmt.Is(res, HttpStatusCode.OK);
        var states = (await res.Json()).EnumerateArray().ToList();
        Assert.Equal(IndianStates.All.Length, states.Count);
        Assert.Contains(states, s => s.Str("code") == "29" && s.Str("name") == "Karnataka");
        Assert.DoesNotContain(states, s => s.Str("code") == "99");
    }
}
