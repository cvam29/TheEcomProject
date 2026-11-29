using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class CustomerTests(ApiFactory f)
{
    private static async Task<JsonElement> List(HttpClient c, string q)
    {
        var res = await c.GetAsync($"/admin/customers?q={Uri.EscapeDataString(q)}&pageSize=100");
        await Mgmt.Is(res, HttpStatusCode.OK);
        return await res.Json();
    }

    private static Task<HttpResponseMessage> Block(HttpClient c, Guid id, bool isBlocked) =>
        c.PutAsJsonAsync($"/admin/customers/{id}/blocked", new { isBlocked });

    [Fact]
    public async Task Customers_ExcludesStaff()
    {
        var c = await Mgmt.Owner(f);
        var emails = (await List(c, "demo.local")).GetProperty("items").EnumerateArray().Select(i => i.Str("email")).ToList();
        Assert.Contains("customer@demo.local", emails);
        Assert.DoesNotContain("staff@demo.local", emails);
        Assert.DoesNotContain("owner@demo.local", emails);
        Assert.DoesNotContain(emails, e => e!.StartsWith("u-")); // staff made by other tests
        // search also matches the name, case-insensitively
        Assert.Contains("customer@demo.local", (await List(c, "demo CUSTOMER")).GetProperty("items").EnumerateArray().Select(i => i.Str("email")));
        // and staff may view customers
        await Mgmt.Is(await (await f.ClientAs("staff@demo.local")).GetAsync("/admin/customers"), HttpStatusCode.OK);
        await Mgmt.Is(await (await UserWith(f, Ecom.Api.Auth.Permissions.OrdersView)).GetAsync("/admin/customers"), HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Customers_TotalSpent_IsHeld()
    {
        var (cust, email) = await NewCustomer(f);
        await Mgmt.Is(await cust.PostAsJsonAsync("/store/me/addresses", new
        {
            label = "Home", fullName = "Asha Rao", phone = "9876543210", line1 = "1 Lake Road", city = "Bengaluru", stateCode = "29", pincode = "560038",
        }), HttpStatusCode.Created);
        var (a, _, _) = await Mgmt.NewOrder(f, price: 1000m, client: cust, email: email);
        var (b, _, _) = await Mgmt.NewOrder(f, price: 500m, client: cust, email: email);
        await Mgmt.NewOrder(f, price: 700m, email: email); // a guest order with the same email isn't theirs
        var c = await Mgmt.Owner(f);
        await Mgmt.Is(await Mgmt.Pay(c, a, 1000m), HttpStatusCode.Created);
        await Mgmt.Is(await Mgmt.Refund(c, a, 200m), HttpStatusCode.Created);
        await Mgmt.Is(await Mgmt.Pay(c, b, 100m, result: "Failed"), HttpStatusCode.Created);

        var item = Assert.Single((await List(c, email)).GetProperty("items").EnumerateArray());
        Assert.Equal(2, item.GetProperty("orderCount").GetInt32());
        Assert.Equal(800m, item.Dec("totalSpent"));
        Assert.False(item.GetProperty("isBlocked").GetBoolean());
        var id = item.GetProperty("id").GetGuid();

        var res = await c.GetAsync($"/admin/customers/{id}");
        await Mgmt.Is(res, HttpStatusCode.OK);
        var d = await res.Json();
        Assert.Equal(email, d.Str("email"));
        Assert.Equal(800m, d.Dec("totalSpent"));
        Assert.Equal([b, a], d.GetProperty("orders").EnumerateArray().Select(o => o.Str("number")!).ToArray()); // newest first
        Assert.Equal("Bengaluru", Assert.Single(d.GetProperty("addresses").EnumerateArray()).Str("city"));
        await Mgmt.Is(await c.GetAsync($"/admin/customers/{Guid.NewGuid()}"), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task BlockCustomer_StaffId_404()
    {
        var c = await Mgmt.Owner(f);
        foreach (var email in new[] { "staff@demo.local", "owner@demo.local", "manager@demo.local" })
        {
            var id = await f.UserIdAsync(email);
            await Mgmt.Is(await c.GetAsync($"/admin/customers/{id}"), HttpStatusCode.NotFound);
            await Mgmt.Is(await Block(c, id, true), HttpStatusCode.NotFound);
        }
        Assert.Equal(HttpStatusCode.OK, (await f.LoginAsync("staff@demo.local")).StatusCode); // untouched
    }

    [Fact]
    public async Task BlockCustomer_LoginFails()
    {
        var (_, email) = await NewCustomer(f);
        var login = await (await f.LoginAsync(email)).Json();
        var refreshToken = login.GetProperty("refreshToken").GetString();
        var id = await f.UserIdAsync(email);
        var c = await Mgmt.Owner(f);

        var res = await Block(c, id, true);
        await Mgmt.Is(res, HttpStatusCode.OK);
        Assert.True((await res.Json()).GetProperty("isBlocked").GetBoolean());
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.LoginAsync(email)).StatusCode);
        // the security stamp was rotated: the old refresh token is dead
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.Anonymous().PostAsJsonAsync("/auth/refresh", new { refreshToken })).StatusCode);

        await Mgmt.Is(await Block(c, id, false), HttpStatusCode.OK);
        Assert.Equal(HttpStatusCode.OK, (await f.LoginAsync(email)).StatusCode);
        await Mgmt.Is(await c.PutAsJsonAsync($"/admin/customers/{id}/blocked", new { }), HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Staff_CannotBlockCustomer_403()
    {
        var (_, email) = await NewCustomer(f);
        var id = await f.UserIdAsync(email);
        var staff = await f.ClientAs("staff@demo.local");
        await Mgmt.Is(await staff.GetAsync($"/admin/customers/{id}"), HttpStatusCode.OK); // customers.view
        await Mgmt.Is(await Block(staff, id, true), HttpStatusCode.Forbidden);
        Assert.Equal(HttpStatusCode.OK, (await f.LoginAsync(email)).StatusCode);
    }
}
