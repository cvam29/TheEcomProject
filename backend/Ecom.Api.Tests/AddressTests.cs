using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class AddressTests(ApiFactory f)
{
    private static object A(string label, string state = "29", string pincode = "560001", string fullName = "Kiran") =>
        new { label, fullName, phone = "9000000005", line1 = $"{label} street", line2 = (string?)null, city = "Bengaluru", stateCode = state, pincode };

    private static async Task<JsonElement> Add(HttpClient c, object body)
    {
        var res = await c.PostAsJsonAsync("/store/me/addresses", body);
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return await res.Json();
    }

    private static async Task<JsonElement[]> List(HttpClient c) => (await (await c.GetAsync("/store/me/addresses")).Json()).EnumerateArray().ToArray();

    [Fact]
    public async Task Addresses_FirstIsDefault_SetDefaultMovesIt()
    {
        var (c, _) = await NewCustomer(f);
        Assert.Empty(await List(c));
        var home = await Add(c, A("Home"));
        var work = await Add(c, A("Work", state: "27"));
        Assert.True(home.GetProperty("isDefault").GetBoolean());
        Assert.False(work.GetProperty("isDefault").GetBoolean());
        Assert.Equal("Work", work.GetProperty("label").GetString());
        Assert.Equal("27", work.GetProperty("stateCode").GetString());
        var workId = work.GetProperty("id").GetGuid();
        var homeId = home.GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.NoContent, (await c.PostAsync($"/store/me/addresses/{workId}/default", null)).StatusCode);
        var list = await List(c);
        Assert.Equal([workId, homeId], list.Select(x => x.GetProperty("id").GetGuid())); // default first
        Assert.Equal([true, false], list.Select(x => x.GetProperty("isDefault").GetBoolean()));

        // editing keeps the default flag; deleting the default promotes the other
        var edited = await (await c.PutAsJsonAsync($"/store/me/addresses/{workId}", A("Office", state: "07"))).Json();
        Assert.Equal(("Office", "07", true), (edited.GetProperty("label").GetString(), edited.GetProperty("stateCode").GetString(), edited.GetProperty("isDefault").GetBoolean()));
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync($"/store/me/addresses/{workId}")).StatusCode);
        var left = Assert.Single(await List(c));
        Assert.True(left.GetProperty("isDefault").GetBoolean());
    }

    [Fact]
    public async Task Addresses_OtherUser_404()
    {
        var (a, _) = await NewCustomer(f);
        var (b, _) = await NewCustomer(f);
        var id = (await Add(a, A("Home"))).GetProperty("id").GetGuid();
        Assert.Empty(await List(b));
        Assert.Equal(HttpStatusCode.NotFound, (await b.PutAsJsonAsync($"/store/me/addresses/{id}", A("Mine"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.DeleteAsync($"/store/me/addresses/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/store/me/addresses/{id}/default", null)).StatusCode);
        Assert.Equal("Home", Assert.Single(await List(a)).GetProperty("label").GetString());
    }

    [Fact]
    public async Task Addresses_Validation_400()
    {
        var (c, _) = await NewCustomer(f);
        foreach (var (body, field) in new (object, string)[]
                 {
                     (A("Home", state: "25"), "stateCode"), (A("Home", pincode: "012345"), "pincode"), (A("Home", pincode: "56001"), "pincode"),
                     (A("Home", fullName: " "), "fullName"),
                 })
        {
            var res = await c.PostAsJsonAsync("/store/me/addresses", body);
            Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
            Assert.True((await res.Json()).GetProperty("errors").TryGetProperty(field, out _), field);
        }
        Assert.Empty(await List(c));
    }
}
