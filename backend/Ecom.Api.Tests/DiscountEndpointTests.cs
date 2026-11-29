using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Data;
using Microsoft.Extensions.DependencyInjection;
using static Ecom.Api.Tests.CatalogHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class DiscountEndpointTests(ApiFactory f)
{
    private Task<HttpClient> Owner() => f.ClientAs("owner@demo.local");
    private static string NewCode() => ("T" + Guid.NewGuid().ToString("N"))[..12].ToUpperInvariant();

    private static Task<HttpResponseMessage> Post(HttpClient c, object body) => c.PostAsJsonAsync("/admin/discounts", body);

    private static async Task<JsonElement> Created(HttpClient c, object body)
    {
        var res = await Post(c, body);
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return await res.Json();
    }

    private async Task SetUsed(Guid id, int used)
    {
        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var d = await db.Discounts.FindAsync(id);
        d!.UsedCount = used;
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task Create_IstOffsetDates_StoredAsSameInstant()
    {
        // Npgsql's timestamptz only takes offset 0; an IST offset from the admin used to be a 500.
        var o = await Owner();
        var starts = DateTimeOffset.Parse("2026-12-01T00:00:00+05:30");
        var ends = DateTimeOffset.Parse("2026-12-31T23:59:59+05:30");
        var d = await Created(o, new { code = NewCode(), type = "Percent", value = 10, startsAt = starts, endsAt = ends });
        var id = d.GetProperty("id").GetGuid();
        var read = await (await o.GetAsync($"/admin/discounts/{id}")).Json();
        Assert.Equal(starts, read.GetProperty("startsAt").GetDateTimeOffset()); // DateTimeOffset equality is by instant
        Assert.Equal(ends, read.GetProperty("endsAt").GetDateTimeOffset());

        var res = await o.PutAsJsonAsync($"/admin/discounts/{id}", new
        {
            code = d.GetProperty("code").GetString(), type = "Percent", value = 10, startsAt = starts.AddDays(1), endsAt = ends,
        });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(starts.AddDays(1), (await res.Json()).GetProperty("startsAt").GetDateTimeOffset());
    }

    [Fact]
    public async Task Create_LowercaseCode_StoredUpper()
    {
        var o = await Owner();
        var code = NewCode();
        var d = await Created(o, new { code = $"  {code.ToLowerInvariant()} ", type = "Percent", value = 10 });
        Assert.Equal(code, d.GetProperty("code").GetString());
        Assert.Equal("Percent", d.GetProperty("type").GetString());
        Assert.Equal("Active", d.GetProperty("status").GetString());
        Assert.True(d.GetProperty("isActive").GetBoolean());
        Assert.Equal(0, d.GetProperty("usedCount").GetInt32());
        var got = await (await o.GetAsync($"/admin/discounts/{d.GetProperty("id").GetGuid()}")).Json();
        Assert.Equal(code, got.GetProperty("code").GetString());
    }

    [Fact]
    public async Task DuplicateCode_CaseInsensitive_409_duplicate()
    {
        var o = await Owner();
        var code = NewCode();
        await Created(o, new { code, type = "Fixed", value = 5 });
        await AssertConflict(await Post(o, new { code = code.ToLowerInvariant(), type = "Fixed", value = 5 }), "duplicate", "code");
        var other = await Created(o, new { code = NewCode(), type = "Fixed", value = 5 });
        await AssertConflict(await o.PutAsJsonAsync($"/admin/discounts/{other.GetProperty("id").GetGuid()}",
            new { code = code.ToLowerInvariant(), type = "Fixed", value = 5 }), "duplicate", "code");
    }

    [Theory]
    [InlineData("Percent", 100.01, null, null)]
    [InlineData("Percent", 0, null, null)]
    [InlineData("Fixed", -5, null, null)]
    [InlineData("Fixed", 0.001, null, null)]
    [InlineData("Fixed", 5, -1.0, null)]
    [InlineData("Fixed", 5, null, 0)]
    public async Task InvalidNumbers_400(string type, double value, double? min, int? maxUses)
    {
        var o = await Owner();
        var res = await Post(o, new { code = NewCode(), type, value, minSubtotal = min, maxUses });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Percent_Over100_400()
    {
        var o = await Owner();
        var res = await Post(o, new { code = NewCode(), type = "Percent", value = 101 });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.True((await res.Json()).GetProperty("errors").TryGetProperty("value", out _));
        Assert.Equal(HttpStatusCode.Created, (await Post(o, new { code = NewCode(), type = "Percent", value = 100 })).StatusCode);
    }

    [Fact]
    public async Task Validation_CodeAndWindow_400()
    {
        var o = await Owner();
        Assert.Equal(HttpStatusCode.BadRequest, (await Post(o, new { code = "   ", type = "Fixed", value = 5 })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Post(o, new { code = new string('A', 51), type = "Fixed", value = 5 })).StatusCode);
        var s = DateTimeOffset.UtcNow;
        var bad = await Post(o, new { code = NewCode(), type = "Fixed", value = 5, startsAt = s, endsAt = s });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.True((await bad.Json()).GetProperty("errors").TryGetProperty("endsAt", out _));
        Assert.Equal(HttpStatusCode.Created, (await Post(o, new { code = NewCode(), type = "Fixed", value = 5, startsAt = s, endsAt = s.AddDays(1) })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Post(o, new { code = NewCode(), type = "Bogus", value = 5 })).StatusCode);
    }

    [Fact]
    public async Task Update_ChangesFields_AndRoundsValue()
    {
        var o = await Owner();
        var d = await Created(o, new { code = NewCode(), type = "Fixed", value = 5 });
        var id = d.GetProperty("id").GetGuid();
        var code = NewCode();
        var res = await o.PutAsJsonAsync($"/admin/discounts/{id}", new { code, type = "Percent", value = 12.345, minSubtotal = 100, maxUses = 3, isActive = false });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var u = await res.Json();
        Assert.Equal(code, u.GetProperty("code").GetString());
        Assert.Equal("Percent", u.GetProperty("type").GetString());
        Assert.Equal(12.35m, u.GetProperty("value").GetDecimal());
        Assert.Equal(3, u.GetProperty("maxUses").GetInt32());
        Assert.Equal("Inactive", u.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await o.PutAsJsonAsync($"/admin/discounts/{Guid.NewGuid()}", new { code = NewCode(), type = "Fixed", value = 1 })).StatusCode);
    }

    [Fact]
    public async Task Delete_Unused_204()
    {
        var o = await Owner();
        var unused = (await Created(o, new { code = NewCode(), type = "Fixed", value = 5 })).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NoContent, (await o.DeleteAsync($"/admin/discounts/{unused}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await o.GetAsync($"/admin/discounts/{unused}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await o.DeleteAsync($"/admin/discounts/{unused}")).StatusCode);
    }

    [Fact]
    public async Task Delete_Used_409()
    {
        var o = await Owner();
        var id = (await Created(o, new { code = NewCode(), type = "Fixed", value = 5 })).GetProperty("id").GetGuid();
        await SetUsed(id, 1);
        await AssertConflict(await o.DeleteAsync($"/admin/discounts/{id}"), "in_use");
        Assert.Equal(HttpStatusCode.OK, (await o.GetAsync($"/admin/discounts/{id}")).StatusCode);
    }

    [Fact]
    public async Task Staff_CannotView_403()
    {
        var staff = await f.ClientAs("staff@demo.local");
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.GetAsync("/admin/discounts")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Post(staff, new { code = NewCode(), type = "Fixed", value = 5 })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.Anonymous().GetAsync("/admin/discounts")).StatusCode);
    }

    [Fact]
    public async Task ViewOnly_CanList_CannotManage_ManageIncludesView()
    {
        var o = await Owner();
        var id = (await Created(o, new { code = NewCode(), type = "Fixed", value = 5 })).GetProperty("id").GetGuid();
        var v = await UserWith(f, "discounts.view");
        Assert.Equal(HttpStatusCode.OK, (await v.GetAsync("/admin/discounts")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Post(v, new { code = NewCode(), type = "Fixed", value = 5 })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await v.DeleteAsync($"/admin/discounts/{id}")).StatusCode);
        var m = await UserWith(f, "discounts.manage");
        Assert.Equal(HttpStatusCode.OK, (await m.GetAsync("/admin/discounts")).StatusCode);
    }

    [Fact]
    public async Task List_DerivedStatus()
    {
        var o = await Owner();
        var now = DateTimeOffset.UtcNow;
        async Task<string> Make(Dictionary<string, object?> extra, int used = 0)
        {
            var code = NewCode();
            var body = new Dictionary<string, object?> { ["code"] = code, ["type"] = "Fixed", ["value"] = 5 };
            foreach (var (k, v) in extra) body[k] = v;
            var d = await Created(o, body);
            if (used > 0) await SetUsed(d.GetProperty("id").GetGuid(), used);
            return code;
        }
        var active = await Make([]);
        var scheduled = await Make(new() { ["startsAt"] = now.AddDays(1) });
        var expired = await Make(new() { ["startsAt"] = now.AddDays(-2), ["endsAt"] = now.AddDays(-1) });
        var usedUp = await Make(new() { ["maxUses"] = 2 }, used: 2);
        var inactive = await Make(new() { ["isActive"] = false });
        var list = await (await o.GetAsync("/admin/discounts")).Json();
        string Status(string code) => list.EnumerateArray().First(x => x.GetProperty("code").GetString() == code).GetProperty("status").GetString()!;
        Assert.Equal("Active", Status(active));
        Assert.Equal("Scheduled", Status(scheduled));
        Assert.Equal("Expired", Status(expired));
        Assert.Equal("UsedUp", Status(usedUp));
        Assert.Equal("Inactive", Status(inactive));
    }

    [Fact]
    public async Task Create_IntegerOrUndefinedType_400()
    {
        var o = await Owner();
        foreach (var type in new object[] { 7, 0, "7", "Bogus" })
            Assert.Equal(HttpStatusCode.BadRequest, (await Post(o, new { code = NewCode(), type, value = 10 })).StatusCode);
        var d = await Created(o, new { code = NewCode(), type = "Fixed", value = 10 });
        Assert.Equal("Fixed", d.GetProperty("type").GetString()); // still serialised as a name
        Assert.Equal("Active", d.GetProperty("status").GetString());
    }
}
