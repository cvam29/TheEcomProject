using System.Net;
using System.Text.Json;
using Ecom.Api.Features.Dashboard;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

public class DashboardWindowTests
{
    [Fact]
    public void Since_StartsAtIstMidnight()
    {
        // 29 Nov 00:30 IST is still 28 Nov in UTC; "today" starts at 29 Nov 00:00 IST = 28 Nov 18:30 UTC.
        var now = new DateTimeOffset(2026, 11, 28, 19, 0, 0, TimeSpan.Zero);
        Assert.Equal(new DateTimeOffset(2026, 11, 28, 18, 30, 0, TimeSpan.Zero), DashboardEndpoints.Since(now, days: 1));
        Assert.Equal(new DateTimeOffset(2026, 11, 22, 18, 30, 0, TimeSpan.Zero), DashboardEndpoints.Since(now, days: 7)); // today and the 6 days before
        Assert.Equal(TimeSpan.Zero, DashboardEndpoints.Since(now, days: 30).Offset); // Npgsql only takes UTC
        // 28 Nov 18:00 UTC is 23:30 IST on 28 Nov
        Assert.Equal(new DateTimeOffset(2026, 11, 27, 18, 30, 0, TimeSpan.Zero), DashboardEndpoints.Since(now.AddHours(-1), days: 1));
    }
}

[Collection("api")]
public class DashboardTests(ApiFactory f)
{
    private static async Task<JsonElement> Get(HttpClient c)
    {
        var res = await c.GetAsync("/admin/dashboard");
        await Mgmt.Is(res, HttpStatusCode.OK);
        return await res.Json();
    }

    [Fact]
    public async Task Dashboard_CountsLowStockLatest()
    {
        var c = await Mgmt.Owner(f);
        await Mgmt.NewOrder(f); // so there are at least 5 orders even on a fresh database
        var before = await Get(c);

        // a variant that is out of stock and far below a big threshold, so it sorts first
        var type = await ProductHelpers.NewType(c);
        var cat = await ProductHelpers.NewCategory(c);
        var low = new { sku = Uniq("LOW"), name = "Default", options = new { Size = "M" }, price = 1000m, stock = 2, trackInventory = true, lowStockThreshold = 100_000 };
        var p = await ProductHelpers.Create(c, ProductHelpers.Body(type, cat, [low]));
        var lowId = p.GetProperty("variants")[0].GetProperty("id").GetGuid();
        await Place(f.Anonymous(), Body([Line(lowId, 2)])); // now stock 0

        var (paid, _, _) = await Mgmt.NewOrder(f, price: 1000m);
        await Mgmt.Is(await Mgmt.Pay(c, paid, 600m), HttpStatusCode.Created);
        await Mgmt.Is(await Mgmt.Pay(c, paid, 400m, result: "Failed"), HttpStatusCode.Created);
        var (refunded, _, _) = await Mgmt.NewOrder(f, price: 500m);
        await Mgmt.Is(await Mgmt.SetStatus(c, refunded, "Confirmed"), HttpStatusCode.OK);
        await Mgmt.Is(await Mgmt.Pay(c, refunded, 500m), HttpStatusCode.Created);
        await Mgmt.Is(await Mgmt.Refund(c, refunded, 100m), HttpStatusCode.Created);
        var (cancelled, _, _) = await Mgmt.NewOrder(f, price: 300m);
        await Mgmt.Is(await Mgmt.Pay(c, cancelled, 300m), HttpStatusCode.Created);
        await Mgmt.Is(await Mgmt.Cancel(c, cancelled, new { method = "Cash" }), HttpStatusCode.OK);

        var after = await Get(c);
        Assert.Equal(4, after.GetProperty("ordersToday").GetInt32() - before.GetProperty("ordersToday").GetInt32());
        Assert.Equal(4, after.GetProperty("orders7d").GetInt32() - before.GetProperty("orders7d").GetInt32());
        Assert.Equal(2, after.GetProperty("pendingOrders").GetInt32() - before.GetProperty("pendingOrders").GetInt32()); // low + paid
        Assert.Equal(1000m, after.Dec("revenue7d") - before.Dec("revenue7d")); // held: 600 + (500 − 100); the cancelled order holds nothing
        Assert.Equal(1000m, after.Dec("revenue30d") - before.Dec("revenue30d"));

        var lowStock = after.GetProperty("lowStock").EnumerateArray().ToList();
        Assert.InRange(lowStock.Count, 1, 10);
        Assert.Equal(lowId, lowStock[0].GetProperty("variantId").GetGuid());
        Assert.Equal(0, lowStock[0].GetProperty("stock").GetInt32());
        Assert.Equal(p.GetProperty("name").GetString(), lowStock[0].Str("productName"));
        Assert.All(lowStock, v => Assert.True(v.GetProperty("stock").GetInt32() <= v.GetProperty("lowStockThreshold").GetInt32()));

        var latest = after.GetProperty("latestOrders").EnumerateArray().Select(o => o.Str("number")!).ToList();
        Assert.Equal(5, latest.Count);
        Assert.Equal([cancelled, refunded, paid], latest.Take(3).ToArray());
        Assert.Equal("Cancelled", after.GetProperty("latestOrders")[0].Str("status"));

        await Mgmt.Is(await (await f.ClientAs("staff@demo.local")).GetAsync("/admin/dashboard"), HttpStatusCode.OK);
        await Mgmt.Is(await (await UserWith(f, Ecom.Api.Auth.Permissions.ProductsView)).GetAsync("/admin/dashboard"), HttpStatusCode.Forbidden);
    }
}
