using System.Security.Claims;
using Ecom.Api.Data;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Ecom.Api.Auth;

public static class AuthSetup
{
    public const string StaffPolicy = "staff";
    public const string StaffClaim = "is_staff";
    public const string CustomerPolicy = "customer";

    public static void AddAuth(this IServiceCollection services)
    {
        // A fixed app name so `dotnet run` and the container (sharing one DB key ring) accept each other's tokens.
        services.AddDataProtection().SetApplicationName("Ecom.Api").PersistKeysToDbContext<AppDbContext>();

        services.AddIdentityApiEndpoints<AppUser>(o => o.User.RequireUniqueEmail = true)
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddClaimsPrincipalFactory<AppClaimsFactory>()
            .AddErrorDescriber<ConflictWatch>()
            .AddSignInManager<AppSignInManager>();

        var auth = services.AddAuthorizationBuilder()
            .AddPolicy(StaffPolicy, p => p.RequireAuthenticatedUser().RequireClaim(StaffClaim, "true"))
            .AddPolicy(CustomerPolicy, p => p.RequireAuthenticatedUser().RequireAssertion(c => !c.User.IsStaff()));
        foreach (var p in Permissions.All)
            auth.AddPolicy(p, policy => policy.RequireClaim(Permissions.ClaimType, Permissions.Satisfying(p)));
        services.AddSingleton<IAuthorizationPolicyProvider, AnyOfPolicyProvider>();
    }

    /// <summary>The /admin group: authenticated staff only. Endpoints add <c>.RequireAuthorization(Permissions.X)</c>.</summary>
    public static RouteGroupBuilder MapAdmin(this WebApplication app) =>
        app.MapGroup("/admin").RequireAuthorization(StaffPolicy);

    /// <summary>The /store/me group: an authenticated customer. Staff are refused (403): their accounts aren't shoppers.</summary>
    public static RouteGroupBuilder MapCustomer(this WebApplication app) =>
        app.MapGroup("/store/me").RequireAuthorization(CustomerPolicy);

    public static bool IsStaff(this ClaimsPrincipal user) => user.HasClaim(StaffClaim, "true");

    /// <summary>The signed-in user's id, or null when anonymous.</summary>
    public static Guid? UserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}

/// <summary>Registered policies as usual, plus <c>any:a|b</c> names from <see cref="Permissions.AnyOf"/>, built on first use.</summary>
public class AnyOfPolicyProvider(IOptions<AuthorizationOptions> options) : DefaultAuthorizationPolicyProvider(options)
{
    public override async Task<AuthorizationPolicy?> GetPolicyAsync(string name) =>
        await base.GetPolicyAsync(name) ?? (name.StartsWith(Permissions.AnyOfPrefix)
            ? new AuthorizationPolicyBuilder()
                .RequireClaim(Permissions.ClaimType, name[Permissions.AnyOfPrefix.Length..].Split('|').SelectMany(Permissions.Satisfying))
                .Build()
            : null);
}

/// <summary>Adds the is_staff claim; the base factory already adds roles and their permission claims.</summary>
public class AppClaimsFactory(UserManager<AppUser> users, RoleManager<IdentityRole<Guid>> roles, IOptions<IdentityOptions> options)
    : UserClaimsPrincipalFactory<AppUser, IdentityRole<Guid>>(users, roles, options)
{
    protected override async Task<ClaimsIdentity> GenerateClaimsAsync(AppUser user)
    {
        var id = await base.GenerateClaimsAsync(user);
        if (user.IsStaff) id.AddClaim(new Claim(AuthSetup.StaffClaim, "true"));
        return id;
    }
}

/// <summary>Blocked users can't log in. Refresh is cut off by rotating the security stamp when blocking.</summary>
public class AppSignInManager(
    UserManager<AppUser> users, IHttpContextAccessor ctx, IUserClaimsPrincipalFactory<AppUser> factory,
    IOptions<IdentityOptions> options, ILogger<SignInManager<AppUser>> logger, IAuthenticationSchemeProvider schemes,
    IUserConfirmation<AppUser> confirmation, AppDbContext db, IdentityErrorDescriber errors)
    : SignInManager<AppUser>(users, ctx, factory, options, logger, schemes, confirmation)
{
    public override async Task<bool> CanSignInAsync(AppUser user) => !user.IsBlocked && await base.CanSignInAsync(user);

    /// <summary>
    /// Each password check writes the user row (failed count up, or reset to 0) under Identity's concurrency stamp.
    /// When that write loses to a concurrent attempt, Identity returns Failed (even for a correct password) and the
    /// failure goes uncounted. So on a stamp conflict we reload the user and run the check once more.
    /// Trade-off: no row lock or transaction, so the PBKDF2 hash runs without holding a pooled connection; the cost is
    /// a second hash on conflict, and an attempt that loses twice in a row (3+ concurrent logins for one account) still
    /// fails, as Identity intends, rather than queueing.
    /// </summary>
    public override async Task<SignInResult> CheckPasswordSignInAsync(AppUser user, string password, bool lockoutOnFailure)
    {
        var watch = (ConflictWatch)errors;
        watch.Conflicted = false;
        var result = await base.CheckPasswordSignInAsync(user, password, lockoutOnFailure);
        if (!watch.Conflicted) return result;
        await db.Entry(user).ReloadAsync();
        return await base.CheckPasswordSignInAsync(user, password, lockoutOnFailure);
    }
}

/// <summary>
/// Scoped, so the user store and the sign-in manager of one request share it. The EF user store reports a lost
/// concurrency-stamp update (DbUpdateConcurrencyException) as this error; the flag lets the sign-in manager see it,
/// since <c>CheckPasswordSignInAsync</c> folds it into a plain Failed.
/// </summary>
public class ConflictWatch : IdentityErrorDescriber
{
    public bool Conflicted { get; set; }

    public override IdentityError ConcurrencyFailure()
    {
        Conflicted = true;
        return base.ConcurrencyFailure();
    }
}
