using System.Net;
using System.Net.Http.Json;
using System.Reflection;
using System.Text.Json;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Ecom.Api.Tests;

/// <summary>M1.3: permission semantics, Owner protection, duplicate mapping, factory helpers, fork hook.</summary>
[Collection("api")]
public class HardeningTests(ApiFactory f)
{
    // Policies are checked against the claims the real factory puts in a user's token
    // (no *.view endpoint exists yet, and no test-only endpoint is mapped into the API).
    [Fact]
    public async Task ManagePermission_ImpliesView()
    {
        var user = await PrincipalWith(Permissions.ProductsManage);
        Assert.True(await Allowed(user, Permissions.ProductsView));
        Assert.True(await Allowed(user, Permissions.ProductsManage));
        Assert.False(await Allowed(user, Permissions.CategoriesView));
    }

    [Fact]
    public async Task AnyOf_AllowsEitherPermission()
    {
        var categories = await PrincipalWith(Permissions.CategoriesView);
        var productsManager = await PrincipalWith(Permissions.ProductsManage); // manage => view inside AnyOf too
        var orders = await PrincipalWith(Permissions.OrdersView);
        var policy = Permissions.AnyOf(Permissions.ProductsView, Permissions.CategoriesView);

        Assert.Equal("any:products.view|categories.view", policy);
        Assert.True(await Allowed(categories, policy));
        Assert.True(await Allowed(productsManager, policy));
        Assert.False(await Allowed(orders, policy));
        Assert.Throws<ArgumentException>(() => Permissions.AnyOf("rockets.view"));
    }

    [Fact]
    public async Task DuplicateKey_Race_Maps409()
    {
        var owner = await f.ClientAs("owner@demo.local");
        for (var i = 0; i < 5; i++)
        {
            var name = $"Race {Guid.NewGuid():N}";
            var results = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ =>
                owner.PostAsJsonAsync("/admin/roles", new { name, permissions = new[] { "products.view" } })));
            var codes = results.Select(r => r.StatusCode).Order().ToArray();
            Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Conflict], codes);
            var conflict = await results.Single(r => r.StatusCode == HttpStatusCode.Conflict).Content.ReadFromJsonAsync<JsonElement>();
            Assert.Contains(conflict.GetProperty("code").GetString(), new[] { "role_exists", "duplicate" });
        }
    }

    [Theory]
    [InlineData("IX_Products_Slug", "slug")]
    [InlineData("IX_ProductTypes_Name", "name")]
    [InlineData("IX_AttributeDefinitions_ProductTypeId_Key", "key")]
    [InlineData("IX_ProductVariants_Sku", "sku")]
    [InlineData("RoleNameIndex", "name")]
    [InlineData("UserNameIndex", "email")]
    [InlineData("PK_Categories", null)]
    [InlineData("SomethingCustom", null)]
    public void DuplicateKey_FieldFromConstraint(string constraint, string? field) =>
        Assert.Equal(field, DuplicateKey.Field(constraint));

    [Fact]
    public async Task Variant_OverridesConfig()
    {
        await using var noGst = f.Variant(new Dictionary<string, string?> { ["Store:Gstin"] = "" });
        var variant = await noGst.Anonymous().GetFromJsonAsync<JsonElement>("/store/settings");
        Assert.Equal(JsonValueKind.Null, variant.GetProperty("gstin").ValueKind);

        var standard = await f.Anonymous().GetFromJsonAsync<JsonElement>("/store/settings");
        Assert.Equal("29ABCDE1234F1Z5", standard.GetProperty("gstin").GetString());
    }

    [Fact]
    public async Task ClientAs_CachesToken()
    {
        await f.ClientAs("manager@demo.local");
        var logins = f.Logins;
        var again = await f.ClientAs("manager@demo.local");
        Assert.Equal(logins, f.Logins);
        Assert.Equal(HttpStatusCode.OK, (await again.GetAsync("/admin/me")).StatusCode);
    }

    [Fact]
    public void AppDbContext_IsPartial_WithStoreHook()
    {
        var hook = typeof(AppDbContext).GetMethod("OnModelCreatingStore", BindingFlags.Instance | BindingFlags.NonPublic);
        Assert.NotNull(hook);
        Assert.Equal([typeof(Microsoft.EntityFrameworkCore.ModelBuilder)], hook.GetParameters().Select(p => p.ParameterType));
    }

    [Fact]
    public async Task ClientIp_TrustedOnlyWithKey()
    {
        var keyed = f.Anonymous();
        keyed.DefaultRequestHeaders.Add("X-Client-IP", "203.0.113.9");
        var res = await keyed.GetAsync("/store/settings");
        Assert.Equal("203.0.113.9", res.Headers.GetValues("X-Seen-Client-IP").Single());

        var anonymous = f.NoKey();
        anonymous.DefaultRequestHeaders.Add("X-Client-IP", "203.0.113.9");
        var health = await anonymous.GetAsync("/health");
        Assert.NotEqual("203.0.113.9", health.Headers.TryGetValues("X-Seen-Client-IP", out var v) ? v.Single() : null);
    }

    // --- helpers

    /// <summary>A staff user whose only role holds <paramref name="permissions"/>, as the claims factory builds them for a token.</summary>
    private async Task<System.Security.Claims.ClaimsPrincipal> PrincipalWith(params string[] permissions)
    {
        var owner = await f.ClientAs("owner@demo.local");
        var role = $"P {Guid.NewGuid():N}";
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsJsonAsync("/admin/roles", new { name = role, permissions })).StatusCode);
        var email = $"p-{Guid.NewGuid():N}@demo.local";
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsJsonAsync("/admin/staff",
            new { email, fullName = "Perm Test", password = ApiFactory.DemoPassword, roles = new[] { role } })).StatusCode);

        using var scope = f.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var factory = scope.ServiceProvider.GetRequiredService<IUserClaimsPrincipalFactory<AppUser>>();
        return await factory.CreateAsync((await users.FindByEmailAsync(email))!);
    }

    private async Task<bool> Allowed(System.Security.Claims.ClaimsPrincipal user, string policy)
    {
        using var scope = f.Services.CreateScope();
        var auth = scope.ServiceProvider.GetRequiredService<IAuthorizationService>();
        return (await auth.AuthorizeAsync(user, policy)).Succeeded;
    }

    [Fact]
    public async Task BadBody_Is400_InDevelopmentToo()
    {
        await using var dev = f.Variant(new Dictionary<string, string?> { ["environment"] = "Development" });
        Assert.True(dev.Services.GetRequiredService<IHostEnvironment>().IsDevelopment());
        var owner = await dev.ClientAs("owner@demo.local");
        var integerEnum = await owner.PatchAsJsonAsync("/admin/orders/X/status", new { status = 1 });
        Assert.Equal(HttpStatusCode.BadRequest, integerEnum.StatusCode);
        Assert.Equal("application/problem+json", integerEnum.Content.Headers.ContentType?.MediaType);
        var malformed = await owner.PatchAsync("/admin/orders/X/status", new StringContent("{\"status\":", System.Text.Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, malformed.StatusCode);
    }

    /// <summary>Every /admin endpoint names a permission (or an AnyOf of them), not just the staff group policy.
    /// /admin/me is the one exception: any staff member reads their own profile.</summary>
    [Fact]
    public void AdminEndpoints_AllRequireAPermission()
    {
        var admin = f.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>().Endpoints
            .OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText is { } p && p.StartsWith("/admin") && p != "/admin/me")
            .ToList();
        Assert.True(admin.Count > 30, $"only {admin.Count} /admin routes found");
        var missing = admin.Where(e => !e.Metadata.GetOrderedMetadata<IAuthorizeData>().Any(a =>
                a.Policy is { } pol && (Permissions.All.Contains(pol) || pol.StartsWith(Permissions.AnyOfPrefix))))
            .Select(e => e.DisplayName)
            .ToList();
        Assert.Empty(missing);
    }
}
