using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Ecom.Api.Tests;

[Collection("api")]
public class SkeletonTests(ApiFactory f)
{
    [Fact]
    public async Task Health_NoKey_200() =>
        Assert.Equal(HttpStatusCode.OK, (await f.NoKey().GetAsync("/health")).StatusCode);

    [Fact]
    public async Task StoreSettings_NoKey_401() =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NoKey().GetAsync("/store/settings")).StatusCode);

    [Fact]
    public async Task StoreSettings_WrongKey_401()
    {
        var c = f.NoKey();
        c.DefaultRequestHeaders.Add("X-Api-Key", "nope");
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/store/settings")).StatusCode);
    }

    [Fact]
    public async Task StoreSettings_WithKey_ReturnsConfig()
    {
        var res = await f.Anonymous().GetAsync("/store/settings");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("INR", body.GetProperty("currency").GetString());
        var methods = body.GetProperty("paymentMethods").EnumerateArray().Select(x => x.GetString()!).ToArray();
        Assert.Contains("COD", methods);
        Assert.Contains("BankTransfer", methods);
    }
}
