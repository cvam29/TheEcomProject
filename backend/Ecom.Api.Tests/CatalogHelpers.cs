using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Ecom.Api.Tests;

internal static class CatalogHelpers
{
    public static string Uniq(string prefix) => $"{prefix} {Guid.NewGuid():N}"[..(prefix.Length + 9)];

    /// <summary>A staff user whose only permissions are <paramref name="perms"/>, logged in.</summary>
    public static async Task<HttpClient> UserWith(ApiFactory f, params string[] perms)
    {
        var owner = await f.ClientAs("owner@demo.local");
        var role = Uniq("Role");
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsJsonAsync("/admin/roles", new { name = role, permissions = perms })).StatusCode);
        var email = $"u-{Guid.NewGuid():N}@demo.local";
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsJsonAsync("/admin/staff",
            new { email, fullName = "Test User", password = ApiFactory.DemoPassword, roles = new[] { role } })).StatusCode);
        return await f.ClientAs(email);
    }

    public static async Task<JsonElement> Json(this HttpResponseMessage r) => await r.Content.ReadFromJsonAsync<JsonElement>();

    public static async Task AssertConflict(HttpResponseMessage res, string code, string? field = null)
    {
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        var body = await res.Json();
        Assert.Equal(code, body.GetProperty("code").GetString());
        if (field is not null) Assert.Equal(field, body.GetProperty("field").GetString());
    }
}
