using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Staff;

public record RoleDto(Guid Id, string Name, string[] Permissions);
public record RoleRequest([Required, StringLength(100, MinimumLength = 1)] string Name, [Required] string[] Permissions);

public static class RoleEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/roles").RequireAuthorization(Permissions.StaffManage);

        g.MapGet("/", async (AppDbContext db) =>
        {
            var claims = await db.RoleClaims.Where(c => c.ClaimType == Permissions.ClaimType).ToListAsync();
            var roles = await db.Roles.OrderBy(r => r.Name).ToListAsync();
            return roles.Select(r => new RoleDto(r.Id, r.Name!,
                claims.Where(c => c.RoleId == r.Id).Select(c => c.ClaimValue!).Order().ToArray())).ToList();
        });

        g.MapPost("/", async (RoleRequest req, RoleManager<IdentityRole<Guid>> roles, AppDbContext db) =>
        {
            if (BadPermissions(req) is { } bad) return bad;
            if (await roles.RoleExistsAsync(req.Name)) return RoleExists();

            await using var tx = await db.Database.BeginTransactionAsync();
            var role = new IdentityRole<Guid>(req.Name) { Id = Guid.CreateVersion7() };
            if (!await Check(roles.CreateAsync(role), allowDuplicateName: true)) return RoleExists(); // lost a race
            foreach (var p in req.Permissions.Distinct())
                await Check(roles.AddClaimAsync(role, new Claim(Permissions.ClaimType, p)));
            await tx.CommitAsync();
            return Results.Created($"/admin/roles/{role.Id}", new RoleDto(role.Id, role.Name!, req.Permissions.Distinct().Order().ToArray()));
        }).Produces<RoleDto>(StatusCodes.Status201Created);

        g.MapPut("/{id:guid}", async (Guid id, RoleRequest req, RoleManager<IdentityRole<Guid>> roles,
            UserManager<AppUser> users, AppDbContext db) =>
        {
            if (BadPermissions(req) is { } bad) return bad;
            var role = await roles.FindByIdAsync(id.ToString());
            if (role is null) return Results.NotFound();
            if (role.Name == Permissions.OwnerRole) return OwnerLocked();
            if (await roles.FindByNameAsync(req.Name) is { } other && other.Id != id) return RoleExists();

            await using var tx = await db.Database.BeginTransactionAsync();
            await Check(roles.SetRoleNameAsync(role, req.Name));
            if (!await Check(roles.UpdateAsync(role), allowDuplicateName: true)) return RoleExists();
            var have = (await roles.GetClaimsAsync(role)).Where(c => c.Type == Permissions.ClaimType).ToList();
            var drop = have.Where(c => !req.Permissions.Contains(c.Value)).ToList();
            var grant = req.Permissions.Distinct().Except(have.Select(c => c.Value)).ToList();
            foreach (var c in drop) await Check(roles.RemoveClaimAsync(role, c));
            foreach (var p in grant) await Check(roles.AddClaimAsync(role, new Claim(Permissions.ClaimType, p)));
            // Permissions live in tokens: when they change, rotate stamps so members must sign in again.
            // A rename or no-op save leaves sessions alone. ponytail: one update per member; fine for staff-sized roles.
            if (drop.Count > 0 || grant.Count > 0)
                foreach (var u in await users.GetUsersInRoleAsync(role.Name!))
                    await Check(users.UpdateSecurityStampAsync(u));
            await tx.CommitAsync();
            return Results.Ok(new RoleDto(role.Id, role.Name!, req.Permissions.Distinct().Order().ToArray()));
        }).Produces<RoleDto>();

        g.MapDelete("/{id:guid}", async (Guid id, RoleManager<IdentityRole<Guid>> roles, AppDbContext db) =>
        {
            var role = await roles.FindByIdAsync(id.ToString());
            if (role is null) return Results.NotFound();
            if (role.Name == Permissions.OwnerRole) return OwnerLocked();
            if (await db.UserRoles.AnyAsync(ur => ur.RoleId == id))
                return Problems.Conflict("role_in_use", "Remove this role from its users first");
            await Check(roles.DeleteAsync(role));
            return Results.NoContent();
        });
    }

    private static IResult OwnerLocked() => Problems.Conflict("owner_role_locked", "The Owner role can't be edited or deleted");

    private static IResult? BadPermissions(RoleRequest req) =>
        req.Permissions.Except(Permissions.All).ToArray() is { Length: > 0 } unknown
            ? Problems.Invalid("permissions", "Unknown permissions: " + string.Join(", ", unknown))
            : null;

    private static IResult RoleExists() => Problems.Conflict("role_exists", "A role with this name already exists");

    /// <summary>Throws on failure; with <paramref name="allowDuplicateName"/>, a duplicate role name returns false instead.</summary>
    internal static async Task<bool> Check(Task<IdentityResult> op, bool allowDuplicateName = false)
    {
        var r = await op;
        if (r.Succeeded) return true;
        if (allowDuplicateName && r.Errors.All(e => e.Code == nameof(IdentityErrorDescriber.DuplicateRoleName))) return false;
        throw new InvalidOperationException(string.Join("; ", r.Errors.Select(e => e.Description)));
    }
}
