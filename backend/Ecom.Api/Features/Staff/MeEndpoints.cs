using System.Security.Claims;
using Ecom.Api.Auth;
using Ecom.Api.Data;
using Microsoft.AspNetCore.Identity;

namespace Ecom.Api.Features.Staff;

public record MeDto(Guid Id, string Email, string FullName, string[] Roles, string[] Permissions);

public static class MeEndpoints
{
    public static void Map(RouteGroupBuilder admin) =>
        // Roles and permissions come from the token, so they change on the next login/refresh.
        admin.MapGet("/me", async (ClaimsPrincipal principal, UserManager<AppUser> users) =>
        {
            var user = await users.GetUserAsync(principal);
            if (user is null) return Results.Unauthorized();
            return Results.Ok(new MeDto(user.Id, user.Email!, user.FullName,
                principal.FindAll(ClaimTypes.Role).Select(c => c.Value).Distinct().Order().ToArray(),
                principal.FindAll(Permissions.ClaimType).Select(c => c.Value).Distinct().Order().ToArray()));
        }).Produces<MeDto>();
}
