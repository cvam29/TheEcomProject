using System.Security.Claims;
using Ecom.Api.Auth;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data.Seed;

/// <summary>Idempotent startup seed: default roles, the Owner from Seed:AdminEmail/AdminPassword, demo users if Seed:DemoUsers,
/// and the Seed:Preset catalog on first boot only (no product types yet).</summary>
public static class Seeder
{
    public const string DemoPassword = "Passw0rd!";

    public static async Task RunAsync(IServiceProvider sp)
    {
        var roles = sp.GetRequiredService<RoleManager<IdentityRole<Guid>>>();
        var users = sp.GetRequiredService<UserManager<AppUser>>();
        var config = sp.GetRequiredService<IConfiguration>();

        foreach (var (name, perms) in Permissions.DefaultRoles)
        {
            var role = await roles.FindByNameAsync(name);
            if (role is null)
            {
                role = new IdentityRole<Guid>(name) { Id = Guid.CreateVersion7() };
                Check(await roles.CreateAsync(role));
            }
            else if (name != Permissions.OwnerRole) continue; // existing roles are the Owner's to edit
            // New roles get their defaults; the Owner role is kept at "all", so new permissions reach it.
            var have = (await roles.GetClaimsAsync(role)).Where(c => c.Type == Permissions.ClaimType).Select(c => c.Value);
            foreach (var p in perms.Except(have))
                Check(await roles.AddClaimAsync(role, new Claim(Permissions.ClaimType, p)));
        }

        if (config["Seed:AdminEmail"] is { Length: > 0 } adminEmail)
            await EnsureUser(users, adminEmail, "Owner", config["Seed:AdminPassword"]
                ?? throw new InvalidOperationException("Seed:AdminPassword is required with Seed:AdminEmail"), Permissions.OwnerRole);

        if (config.GetValue<bool>("Seed:DemoUsers"))
        {
            await EnsureUser(users, "owner@demo.local", "Demo Owner", DemoPassword, "Owner");
            await EnsureUser(users, "manager@demo.local", "Demo Manager", DemoPassword, "Manager");
            await EnsureUser(users, "staff@demo.local", "Demo Staff", DemoPassword, "Staff");
            await EnsureUser(users, "customer@demo.local", "Demo Customer", DemoPassword, role: null);
        }

        // The preset is first-boot only: once the store has any product type, it is the owner's catalog, and a
        // deleted demo product, category or attribute must stay deleted across restarts (and ACA cold starts).
        var db = sp.GetRequiredService<AppDbContext>();
        if (config["Seed:Preset"] is { Length: > 0 } preset && !await db.ProductTypes.AnyAsync())
            await PresetSeeder.RunAsync(db, preset, sp.GetRequiredService<ILoggerFactory>().CreateLogger("PresetSeeder"));
    }

    private static async Task EnsureUser(UserManager<AppUser> users, string email, string fullName, string password, string? role)
    {
        if (await users.FindByEmailAsync(email) is not null) return;
        var user = new AppUser { UserName = email, Email = email, EmailConfirmed = true, FullName = fullName, IsStaff = role is not null };
        Check(await users.CreateAsync(user, password));
        if (role is not null) Check(await users.AddToRoleAsync(user, role));
    }

    private static void Check(IdentityResult r)
    {
        if (!r.Succeeded) throw new InvalidOperationException("Seed failed: " + string.Join("; ", r.Errors.Select(e => e.Description)));
    }
}
