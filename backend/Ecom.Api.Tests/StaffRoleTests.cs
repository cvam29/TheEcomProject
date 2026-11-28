using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Auth;
using Ecom.Api.Data;
using Ecom.Api.Data.Seed;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using static Ecom.Api.Tests.AuthTests;

namespace Ecom.Api.Tests;

[Collection("api")]
public class StaffRoleTests(ApiFactory f)
{
    [Fact]
    public async Task Staff_CannotListStaff_403() =>
        Assert.Equal(HttpStatusCode.Forbidden,
            (await (await f.ClientAs("staff@demo.local")).GetAsync("/admin/staff")).StatusCode);

    [Fact]
    public async Task Manager_CannotCreateRole_403()
    {
        var c = await f.ClientAs("manager@demo.local");
        var res = await c.PostAsJsonAsync("/admin/roles", new { name = Uniq("Nope"), permissions = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Owner_CreatesRoleAndUser_UserGetsPermission()
    {
        var (email, _) = await CreateCatalogEditor();
        var me = await (await f.ClientAs(email)).GetFromJsonAsync<JsonElement>("/admin/me");
        Assert.Equal(["products.manage"], Strings(me.GetProperty("permissions")));
    }

    [Fact]
    public async Task Owner_ListsStaff_Paged()
    {
        var res = await (await f.ClientAs("owner@demo.local")).GetFromJsonAsync<JsonElement>("/admin/staff?pageSize=2");
        Assert.Equal(2, res.GetProperty("items").GetArrayLength());
        Assert.True(res.GetProperty("total").GetInt32() >= 3); // owner, manager, staff; never the customer
        Assert.Equal(1, res.GetProperty("page").GetInt32());
    }

    [Fact]
    public async Task RevokedPermission_LostAfterRefresh()
    {
        var (email, roleId) = await CreateCatalogEditor();
        var tokens = await Login(email);
        var owner = await f.ClientAs("owner@demo.local");

        var put = await owner.PutAsJsonAsync($"/admin/roles/{roleId}", new { name = Uniq("Catalog Editor"), permissions = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);

        // The role change rotates the user's security stamp: the old refresh token is dead...
        var refresh = await f.Anonymous().PostAsJsonAsync("/auth/refresh", new { refreshToken = tokens.Refresh });
        Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);
        // ...and a fresh login carries the reduced permission set.
        var me = await (await f.ClientAs(email)).GetFromJsonAsync<JsonElement>("/admin/me");
        Assert.Empty(Strings(me.GetProperty("permissions")));
    }

    [Fact]
    public async Task Refresh_Untouched_ReturnsNewTokens()
    {
        var (email, _) = await CreateCatalogEditor();
        var tokens = await Login(email);
        var refresh = await f.Anonymous().PostAsJsonAsync("/auth/refresh", new { refreshToken = tokens.Refresh });
        Assert.Equal(HttpStatusCode.OK, refresh.StatusCode);
    }

    [Fact]
    public async Task DisabledStaff_RefreshFails()
    {
        var (email, _) = await CreateCatalogEditor();
        var tokens = await Login(email);
        var owner = await f.ClientAs("owner@demo.local");
        var id = await f.UserIdAsync(email);

        // Keep the current roles so only isBlocked changes (a role change would rotate the stamp on its own).
        var current = await owner.GetFromJsonAsync<JsonElement>($"/admin/staff/{id}");
        var put = await owner.PutAsJsonAsync($"/admin/staff/{id}",
            new { fullName = "Ed Itor", roles = Strings(current.GetProperty("roles")), isBlocked = true });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);

        var refresh = await f.Anonymous().PostAsJsonAsync("/auth/refresh", new { refreshToken = tokens.Refresh });
        Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.LoginAsync(email)).StatusCode);
    }

    [Fact]
    public async Task RenameRole_DoesNotForceReLogin()
    {
        var (email, roleId) = await CreateCatalogEditor();
        var tokens = await Login(email);
        var owner = await f.ClientAs("owner@demo.local");

        var put = await owner.PutAsJsonAsync($"/admin/roles/{roleId}", new { name = Uniq("Renamed"), permissions = new[] { "products.manage" } });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);

        var refresh = await f.Anonymous().PostAsJsonAsync("/auth/refresh", new { refreshToken = tokens.Refresh });
        Assert.Equal(HttpStatusCode.OK, refresh.StatusCode);
    }

    [Fact]
    public async Task NonOwner_StaffManager_CannotGrantOwner_403()
    {
        var admin = await StaffAdmin();
        var (email, _) = await CreateCatalogEditor();
        var id = await f.UserIdAsync(email);
        var ownerId = await f.UserIdAsync("owner@demo.local");

        var grant = await admin.PutAsJsonAsync($"/admin/staff/{id}", new { fullName = "Ed Itor", roles = new[] { "Owner" }, isBlocked = false });
        Assert.Equal(HttpStatusCode.Forbidden, grant.StatusCode);
        var create = await admin.PostAsJsonAsync("/admin/staff",
            new { email = $"o-{Guid.NewGuid():N}@demo.local", fullName = "Wannabe", password = ApiFactory.DemoPassword, roles = new[] { "Owner" } });
        Assert.Equal(HttpStatusCode.Forbidden, create.StatusCode);
        var demote = await admin.PutAsJsonAsync($"/admin/staff/{ownerId}", new { fullName = "Demo Owner", roles = Array.Empty<string>(), isBlocked = false });
        Assert.Equal(HttpStatusCode.Forbidden, demote.StatusCode);
    }

    [Fact]
    public async Task NonOwner_CannotBlockOwner_403()
    {
        var admin = await StaffAdmin();
        var ownerId = await f.UserIdAsync("owner@demo.local");
        var res = await admin.PutAsJsonAsync($"/admin/staff/{ownerId}", new { fullName = "Demo Owner", roles = new[] { "Owner" }, isBlocked = true });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.LoginAsync("owner@demo.local")).StatusCode);
    }

    [Fact]
    public async Task NonOwner_CannotEditOwner_403()
    {
        var admin = await StaffAdmin();
        var ownerId = await f.UserIdAsync("owner@demo.local");

        var rename = await admin.PutAsJsonAsync($"/admin/staff/{ownerId}", new { fullName = "Hacked", roles = new[] { "Owner" }, isBlocked = false });
        Assert.Equal(HttpStatusCode.Forbidden, rename.StatusCode);
        var addRole = await admin.PutAsJsonAsync($"/admin/staff/{ownerId}", new { fullName = "Demo Owner", roles = new[] { "Owner", "Staff" }, isBlocked = false });
        Assert.Equal(HttpStatusCode.Forbidden, addRole.StatusCode);

        var owner = await (await f.ClientAs("owner@demo.local")).GetFromJsonAsync<JsonElement>($"/admin/staff/{ownerId}");
        Assert.Equal("Demo Owner", owner.GetProperty("fullName").GetString());
        Assert.Equal(["Owner"], Strings(owner.GetProperty("roles")));
    }

    [Fact]
    public async Task NonOwner_CannotUnblockOwner_403()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var (email, id, role) = await CreateSecondOwner(owner);
        try
        {
            var block = await owner.PutAsJsonAsync($"/admin/staff/{id}", new { fullName = "Ed Itor", roles = new[] { role, "Owner" }, isBlocked = true });
            Assert.Equal(HttpStatusCode.OK, block.StatusCode);

            var admin = await StaffAdmin();
            var unblock = await admin.PutAsJsonAsync($"/admin/staff/{id}", new { fullName = "Ed Itor", roles = new[] { role, "Owner" }, isBlocked = false });
            Assert.Equal(HttpStatusCode.Forbidden, unblock.StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await f.LoginAsync(email)).StatusCode); // still blocked
        }
        finally { await Demote(owner, id, role); }
    }

    [Fact]
    public async Task Owner_CanGrantOwnerAndBlockAnotherOwner()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var (email, id, role) = await CreateSecondOwner(owner); // grant -> 200 (asserted inside)
        try
        {
            var me = await (await f.ClientAs(email)).GetFromJsonAsync<JsonElement>("/admin/me");
            Assert.Contains("Owner", Strings(me.GetProperty("roles")));

            var block = await owner.PutAsJsonAsync($"/admin/staff/{id}", new { fullName = "Ed Itor", roles = new[] { role, "Owner" }, isBlocked = true });
            Assert.Equal(HttpStatusCode.OK, block.StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await f.LoginAsync(email)).StatusCode);
        }
        finally { await Demote(owner, id, role); }
    }

    [Fact]
    public async Task Owner_CannotBlockSelf_409()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var id = await f.UserIdAsync("owner@demo.local");
        var res = await owner.PutAsJsonAsync($"/admin/staff/{id}", new { fullName = "Demo Owner", roles = new[] { "Owner" }, isBlocked = true });
        await AssertConflict(res, "self_lockout");
    }

    [Fact]
    public async Task DeleteRole_WithUsers_409()
    {
        var (_, roleId) = await CreateCatalogEditor();
        var res = await (await f.ClientAs("owner@demo.local")).DeleteAsync($"/admin/roles/{roleId}");
        await AssertConflict(res, "role_in_use");
    }

    [Fact]
    public async Task DeleteRole_Unused_204()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var role = await (await owner.PostAsJsonAsync("/admin/roles", new { name = Uniq("Temp"), permissions = Array.Empty<string>() }))
            .Content.ReadFromJsonAsync<JsonElement>();
        var res = await owner.DeleteAsync($"/admin/roles/{role.GetProperty("id").GetString()}");
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
    }

    [Fact]
    public async Task OwnerRole_CannotBeEdited_409()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var roles = await owner.GetFromJsonAsync<JsonElement>("/admin/roles");
        var ownerId = roles.EnumerateArray().Single(r => r.GetProperty("name").GetString() == "Owner").GetProperty("id").GetString();

        await AssertConflict(await owner.PutAsJsonAsync($"/admin/roles/{ownerId}", new { name = "Owner", permissions = Array.Empty<string>() }), "owner_role_locked");
        await AssertConflict(await owner.DeleteAsync($"/admin/roles/{ownerId}"), "owner_role_locked");
    }

    [Fact]
    public async Task CreateRole_UnknownPermission_400()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var res = await owner.PostAsJsonAsync("/admin/roles", new { name = Uniq("Bad"), permissions = new[] { "rockets.launch" } });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Seeder_IsIdempotent()
    {
        await RunSeeder();
        var before = await Counts();
        await RunSeeder();
        var after = await Counts();

        Assert.Equal(before, after);
        using var scope = f.Services.CreateScope();
        var roles = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole<Guid>>>();
        foreach (var name in Permissions.DefaultRoles.Keys) Assert.True(await roles.RoleExistsAsync(name));
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        Assert.True(await users.IsInRoleAsync((await users.FindByEmailAsync("owner@demo.local"))!, "Owner"));
    }

    // --- helpers

    private static string Uniq(string prefix) => $"{prefix} {Guid.NewGuid():N}"[..(prefix.Length + 9)];

    private record Tokens(string Access, string Refresh);

    private async Task<Tokens> Login(string email)
    {
        var body = await (await f.LoginAsync(email)).Content.ReadFromJsonAsync<JsonElement>();
        return new(body.GetProperty("accessToken").GetString()!, body.GetProperty("refreshToken").GetString()!);
    }

    /// <summary>Owner creates a "Catalog Editor" role with products.manage and a user with that role.</summary>
    private async Task<(string Email, string RoleId)> CreateCatalogEditor()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var roleName = Uniq("Catalog Editor");
        var roleRes = await owner.PostAsJsonAsync("/admin/roles", new { name = roleName, permissions = new[] { "products.manage" } });
        Assert.Equal(HttpStatusCode.Created, roleRes.StatusCode);
        var role = await roleRes.Content.ReadFromJsonAsync<JsonElement>();

        var email = $"ed-{Guid.NewGuid():N}@demo.local";
        var userRes = await owner.PostAsJsonAsync("/admin/staff",
            new { email, fullName = "Ed Itor", password = ApiFactory.DemoPassword, roles = new[] { roleName } });
        Assert.Equal(HttpStatusCode.Created, userRes.StatusCode);
        return (email, role.GetProperty("id").GetString()!);
    }

    /// <summary>The Owner grants the Owner role to a fresh catalog editor (asserts 200). Undo with <see cref="Demote"/>.</summary>
    private async Task<(string Email, Guid Id, string Role)> CreateSecondOwner(HttpClient owner)
    {
        var (email, _) = await CreateCatalogEditor();
        var id = await f.UserIdAsync(email);
        var role = Strings((await owner.GetFromJsonAsync<JsonElement>($"/admin/staff/{id}")).GetProperty("roles")).Single();
        var grant = await owner.PutAsJsonAsync($"/admin/staff/{id}", new { fullName = "Ed Itor", roles = new[] { role, "Owner" }, isBlocked = false });
        Assert.Equal(HttpStatusCode.OK, grant.StatusCode);
        return (email, id, role);
    }

    /// <summary>Best-effort cleanup of the extra Owner (no asserts: it runs in <c>finally</c>).</summary>
    private static Task Demote(HttpClient owner, Guid id, string role) =>
        owner.PutAsJsonAsync($"/admin/staff/{id}", new { fullName = "Ed Itor", roles = new[] { role }, isBlocked = false });

    /// <summary>A non-owner holding staff.manage (via a custom role), logged in.</summary>
    private async Task<HttpClient> StaffAdmin()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var roleName = Uniq("Staff Admin");
        Assert.Equal(HttpStatusCode.Created,
            (await owner.PostAsJsonAsync("/admin/roles", new { name = roleName, permissions = new[] { "staff.manage" } })).StatusCode);
        var email = $"sa-{Guid.NewGuid():N}@demo.local";
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsJsonAsync("/admin/staff",
            new { email, fullName = "Staff Admin", password = ApiFactory.DemoPassword, roles = new[] { roleName } })).StatusCode);
        return await f.ClientAs(email);
    }

    private static async Task AssertConflict(HttpResponseMessage res, string code)
    {
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(code, body.GetProperty("code").GetString());
    }

    private async Task RunSeeder()
    {
        using var scope = f.Services.CreateScope();
        await Seeder.RunAsync(scope.ServiceProvider);
    }

    private async Task<(int Roles, int Users, int Owners)> Counts()
    {
        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        return (await db.Roles.CountAsync(), await db.Users.CountAsync(), (await users.GetUsersInRoleAsync("Owner")).Count);
    }
}
