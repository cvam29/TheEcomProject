using Microsoft.AspNetCore.Identity;

namespace Ecom.Api.Data;

/// <summary>One table for staff and customers; <see cref="IsStaff"/> opens /admin.</summary>
public class AppUser : IdentityUser<Guid>
{
    public AppUser() => Id = Guid.CreateVersion7();

    public string FullName { get; set; } = "";
    public string? Phone { get; set; }
    public bool IsStaff { get; set; }
    public bool IsBlocked { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
