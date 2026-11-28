using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Features.Staff.RoleEndpoints;

namespace Ecom.Api.Features.Staff;

public record StaffDto(Guid Id, string Email, string FullName, string[] Roles, bool IsBlocked, DateTimeOffset CreatedAt);

public record CreateStaffRequest(
    [Required, EmailAddress, StringLength(256)] string Email,
    [Required, StringLength(200, MinimumLength = 1)] string FullName,
    [Required] string Password,
    [Required] string[] Roles);

public record UpdateStaffRequest([Required, StringLength(200, MinimumLength = 1)] string FullName, [Required] string[] Roles, bool IsBlocked);

public static class StaffEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/staff").RequireAuthorization(Permissions.StaffManage);

        g.MapGet("/", async (int? page, int? pageSize, AppDbContext db) =>
        {
            var (p, size) = Paging.Clamp(page, pageSize);
            var q = db.Users.Where(u => u.IsStaff); // newest first, so someone just added is on page 1
            var items = await Project(q.OrderByDescending(u => u.CreatedAt).ThenBy(u => u.Email).Skip((p - 1) * size).Take(size), db).ToListAsync();
            return new Paged<StaffDto>(items, await q.CountAsync(), p, size);
        });

        g.MapGet("/{id:guid}", async (Guid id, AppDbContext db) =>
            await Project(db.Users.Where(u => u.Id == id && u.IsStaff), db).SingleOrDefaultAsync() is { } dto
                ? Results.Ok(dto) : Results.NotFound()).Produces<StaffDto>();

        g.MapPost("/", async (CreateStaffRequest req, ClaimsPrincipal me, UserManager<AppUser> users, AppDbContext db) =>
        {
            if (await UnknownRoles(req.Roles, db) is { } bad) return bad;
            if (req.Roles.Contains(Permissions.OwnerRole) && !IsOwner(me)) return OwnerOnly();
            if (await users.FindByEmailAsync(req.Email) is not null)
                return Problems.Conflict("email_taken", "A user with this email already exists");

            await using var tx = await db.Database.BeginTransactionAsync();
            var user = new AppUser { UserName = req.Email, Email = req.Email, EmailConfirmed = true, FullName = req.FullName, IsStaff = true };
            var created = await users.CreateAsync(user, req.Password);
            if (!created.Succeeded)
                return Results.ValidationProblem(created.Errors.GroupBy(e => e.Code.StartsWith("Password") ? "password" : "email")
                    .ToDictionary(x => x.Key, x => x.Select(e => e.Description).ToArray()));
            await Check(users.AddToRolesAsync(user, req.Roles.Distinct()));
            await tx.CommitAsync();
            return Results.Created($"/admin/staff/{user.Id}", await Project(db.Users.Where(u => u.Id == user.Id), db).SingleAsync());
        }).Produces<StaffDto>(StatusCodes.Status201Created);

        g.MapPut("/{id:guid}", async (Guid id, UpdateStaffRequest req, ClaimsPrincipal me, UserManager<AppUser> users, AppDbContext db) =>
        {
            if (await UnknownRoles(req.Roles, db) is { } bad) return bad;
            var user = await users.FindByIdAsync(id.ToString());
            if (user is null || !user.IsStaff) return Results.NotFound();

            var current = await users.GetRolesAsync(user);
            var remove = current.Except(req.Roles).ToArray();
            var add = req.Roles.Distinct().Except(current).ToArray();
            if (users.GetUserId(me) == id.ToString() && (req.IsBlocked || remove.Contains(Permissions.OwnerRole)))
                return Problems.Conflict("self_lockout", "You can't block yourself or remove your own Owner role");
            var touchesOwner = add.Contains(Permissions.OwnerRole) || remove.Contains(Permissions.OwnerRole)
                || (req.IsBlocked != user.IsBlocked && current.Contains(Permissions.OwnerRole));
            if (touchesOwner && !IsOwner(me)) return OwnerOnly();

            await using var tx = await db.Database.BeginTransactionAsync();
            if (remove.Length > 0) await Check(users.RemoveFromRolesAsync(user, remove));
            if (add.Length > 0) await Check(users.AddToRolesAsync(user, add));
            var accessChanged = remove.Length > 0 || add.Length > 0 || user.IsBlocked != req.IsBlocked;
            user.FullName = req.FullName;
            user.IsBlocked = req.IsBlocked;
            await Check(users.UpdateAsync(user));
            // Refresh validates the security stamp, so rotating it ends existing sessions (blocked or re-roled).
            if (accessChanged) await Check(users.UpdateSecurityStampAsync(user));
            await tx.CommitAsync();
            return Results.Ok(await Project(db.Users.Where(u => u.Id == id), db).SingleAsync());
        }).Produces<StaffDto>();
    }

    private static bool IsOwner(ClaimsPrincipal me) => me.HasClaim(ClaimTypes.Role, Permissions.OwnerRole);

    /// <summary>Only an Owner may grant or remove the Owner role, or block/unblock an Owner.</summary>
    private static IResult OwnerOnly() =>
        Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Only an Owner can grant or remove the Owner role, or block or unblock an Owner");

    private static IQueryable<StaffDto> Project(IQueryable<AppUser> q, AppDbContext db) =>
        q.Select(u => new StaffDto(u.Id, u.Email!, u.FullName,
            db.UserRoles.Where(ur => ur.UserId == u.Id).Join(db.Roles, ur => ur.RoleId, r => r.Id, (_, r) => r.Name!).OrderBy(n => n).ToArray(),
            u.IsBlocked, u.CreatedAt));

    private static async Task<IResult?> UnknownRoles(string[] names, AppDbContext db)
    {
        var known = await db.Roles.Where(r => names.Contains(r.Name!)).Select(r => r.Name!).ToListAsync();
        var unknown = names.Except(known).ToArray();
        return unknown.Length > 0 ? Problems.Invalid("roles", "Unknown roles: " + string.Join(", ", unknown)) : null;
    }
}
