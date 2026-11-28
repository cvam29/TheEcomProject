using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Auth;

namespace Ecom.Api.Tests;

[Collection("api")]
public class AuthTests(ApiFactory f)
{
    [Fact]
    public async Task Login_Owner_ReturnsTokens()
    {
        var res = await f.LoginAsync("owner@demo.local");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(string.IsNullOrEmpty(body.GetProperty("accessToken").GetString()));
        Assert.False(string.IsNullOrEmpty(body.GetProperty("refreshToken").GetString()));
        Assert.True(body.GetProperty("expiresIn").GetInt64() > 0);
    }

    [Fact]
    public async Task AdminMe_NoToken_401() =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.Anonymous().GetAsync("/admin/me")).StatusCode);

    [Fact]
    public async Task AdminMe_Customer_403() =>
        Assert.Equal(HttpStatusCode.Forbidden,
            (await (await f.ClientAs("customer@demo.local")).GetAsync("/admin/me")).StatusCode);

    [Fact]
    public async Task AdminMe_Owner_HasAllPermissions()
    {
        var me = await (await f.ClientAs("owner@demo.local")).GetFromJsonAsync<JsonElement>("/admin/me");
        Assert.Equal("owner@demo.local", me.GetProperty("email").GetString());
        Assert.Contains("Owner", Strings(me.GetProperty("roles")));
        Assert.Equal(Permissions.All.Order(), Strings(me.GetProperty("permissions")).Order());
    }

    internal static string[] Strings(JsonElement arr) => arr.EnumerateArray().Select(x => x.GetString()!).ToArray();
}
