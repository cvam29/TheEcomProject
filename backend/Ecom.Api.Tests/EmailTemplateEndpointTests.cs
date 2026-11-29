using System.Net;
using System.Net.Http.Json;
using Ecom.Api.Features.Emails;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.Mgmt;

namespace Ecom.Api.Tests;

[Collection("api")]
public class EmailTemplateEndpointTests(ApiFactory f)
{
    private const string Base = "/admin/email-templates";
    private static readonly object Content = new { subject = "S {{order_number}}", heading = "H", body = "B", buttonLabel = (string?)null };

    [Fact]
    public async Task TemplateEndpoints_RequireSettingsManage()
    {
        var orders = await UserWith(f, "orders.manage", "staff.manage");
        var settings = await UserWith(f, "settings.manage");
        var put = new { subject = "S", heading = "H", body = "B", buttonLabel = "Go", isEnabled = true };
        foreach (var (c, code) in new[] { (f.Anonymous(), HttpStatusCode.Unauthorized), (orders, HttpStatusCode.Forbidden) })
        {
            await Is(await c.GetAsync(Base), code);
            await Is(await c.GetAsync($"{Base}/OrderShipped"), code);
            await Is(await c.PutAsJsonAsync($"{Base}/OrderShipped", put), code);
            await Is(await c.PostAsJsonAsync($"{Base}/OrderShipped/preview", Content), code);
            await Is(await c.PostAsJsonAsync($"{Base}/OrderShipped/test", Content), code);
        }
        await Is(await settings.GetAsync(Base), HttpStatusCode.OK);
        await Is(await settings.PostAsJsonAsync($"{Base}/OrderShipped/preview", Content), HttpStatusCode.OK);
    }

    [Fact]
    public async Task List_HasTheEightEmails_InOrder()
    {
        var list = await (await (await Owner(f)).GetAsync(Base)).Json();
        Assert.Equal(EmailKeys.All.Select(d => d.Key), list.EnumerateArray().Select(t => t.GetProperty("key").GetString()));
        var first = list[0];
        Assert.Equal("Order confirmation", first.Str("name"));
        Assert.Equal("A shopper places an order", first.Str("sentWhen"));
        Assert.Equal("Your {{store_name}} order {{order_number}} is confirmed", first.Str("subject"));
        Assert.True(first.GetProperty("isEnabled").GetBoolean());
        await Is(await (await Owner(f)).GetAsync($"{Base}/Nope"), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Put_SavesAndValidates()
    {
        var owner = await Owner(f);
        var before = await (await owner.GetAsync($"{Base}/OrderDelivered")).Json();
        Assert.Contains("order_link", before.GetProperty("placeholders").EnumerateArray().Select(p => p.GetString()));
        try
        {
            var res = await owner.PutAsJsonAsync($"{Base}/OrderDelivered",
                new { subject = " Delivered {{order_number}} ", heading = "Here", body = "Enjoy", buttonLabel = "  ", isEnabled = false });
            await Is(res, HttpStatusCode.OK);
            var saved = await (await owner.GetAsync($"{Base}/OrderDelivered")).Json();
            Assert.Equal(("Delivered {{order_number}}", "Here", "Enjoy", null, false),
                (saved.Str("subject"), saved.Str("heading"), saved.Str("body"), saved.Str("buttonLabel"), saved.GetProperty("isEnabled").GetBoolean()));

            var bad = await owner.PutAsJsonAsync($"{Base}/OrderDelivered",
                new { subject = "", heading = new string('h', 201), body = "x", buttonLabel = new string('b', 61), isEnabled = true });
            await Is(bad, HttpStatusCode.BadRequest);
            var errors = (await bad.Json()).GetProperty("errors");
            Assert.True(errors.TryGetProperty("subject", out _) && errors.TryGetProperty("heading", out _) && errors.TryGetProperty("buttonLabel", out _));
            await Is(await owner.PutAsJsonAsync($"{Base}/Nope", new { subject = "S", heading = "H", body = "B", isEnabled = true }), HttpStatusCode.NotFound);
        }
        finally
        {
            await owner.PutAsJsonAsync($"{Base}/OrderDelivered", new
            {
                subject = before.Str("subject"), heading = before.Str("heading"), body = before.Str("body"), buttonLabel = before.Str("buttonLabel"), isEnabled = true,
            });
        }
    }

    [Fact]
    public async Task Preview_RendersSampleWithoutSaving()
    {
        var owner = await Owner(f);
        var res = await owner.PostAsJsonAsync($"{Base}/OrderConfirmation/preview",
            new { subject = "Hi {{customer_name}} {{nope}}", heading = "<script>alert(1)</script>", body = "Order {{order_number}}", buttonLabel = "Open" });
        await Is(res, HttpStatusCode.OK);
        var p = await res.Json();
        Assert.Equal("Hi Ananya Rao {{nope}}", p.Str("subject"));
        var html = p.Str("html")!;
        Assert.DoesNotContain("<script>", html);
        Assert.Contains("&lt;script&gt;", html);
        Assert.Contains("Order #1042", html);
        Assert.Contains("Whey Protein Isolate", html); // the sample order's items
        Assert.Contains($"href=\"{ApiFactory.Storefront}/orders/1042?token=", html);
        Assert.Contains("Order #1042", p.Str("text"));
        // nothing saved
        Assert.Equal("Your {{store_name}} order {{order_number}} is confirmed", (await (await owner.GetAsync($"{Base}/OrderConfirmation")).Json()).Str("subject"));
    }

    [Fact]
    public async Task Startup_WithSmtp_RequiresEveryLinkUrl()
    {
        await using var v = f.Variant(new Dictionary<string, string?> { ["Email:Smtp:Host"] = "smtp.example.test", ["Email:StaffResetUrl"] = "" });
        var ex = Assert.ThrowsAny<Exception>(() => v.CreateClient());
        Assert.Contains("Email:StaffResetUrl", ex.ToString());
    }

    [Fact]
    public async Task TestSend_GoesToCaller()
    {
        var email = $"u-{Guid.NewGuid():N}@demo.local";
        var owner = await Owner(f);
        var role = Uniq("Role");
        await Is(await owner.PostAsJsonAsync("/admin/roles", new { name = role, permissions = new[] { "settings.manage" } }), HttpStatusCode.Created);
        await Is(await owner.PostAsJsonAsync("/admin/staff", new { email, fullName = "Tess Sender", password = ApiFactory.DemoPassword, roles = new[] { role } }),
            HttpStatusCode.Created);
        var me = await f.ClientAs(email);

        // with no body: the saved template
        var res = await me.PostAsync($"{Base}/OrderShipped/test", JsonContent.Create<object?>(null));
        await Is(res, HttpStatusCode.OK);
        Assert.Equal(email, (await res.Json()).Str("to"));
        var m = Assert.Single(f.Mail.To(email));
        Assert.Equal("Order #1042 is on its way", m.Subject);

        // with the form's unsaved words
        await Is(await me.PostAsJsonAsync($"{Base}/Welcome/test", new { subject = "Try {{store_name}}", heading = "H", body = "B", buttonLabel = "Go" }),
            HttpStatusCode.OK);
        Assert.Equal(2, f.Mail.To(email).Count);
        Assert.Contains(f.Mail.To(email), x => x.Subject == "Try Store");
        await Is(await me.PostAsJsonAsync($"{Base}/Welcome/test", new { subject = "", heading = "H", body = "B" }), HttpStatusCode.BadRequest);
    }
}
