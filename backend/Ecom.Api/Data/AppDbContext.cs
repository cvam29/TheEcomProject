using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

/// <summary>Foundation model. Stores extend it in <c>AppDbContext.Store.cs</c> (<see cref="OnModelCreatingStore"/> runs last).</summary>
public partial class AppDbContext(DbContextOptions<AppDbContext> options)
    : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);
        b.Entity<AppUser>().Property(u => u.FullName).HasMaxLength(200);
        b.Entity<AppUser>().Property(u => u.Phone).HasMaxLength(50);
        OnModelCreatingCatalog(b);
        OnModelCreatingProducts(b);
        OnModelCreatingCollections(b);
        OnModelCreatingDiscounts(b);
        OnModelCreatingOrders(b);
        OnModelCreatingPayments(b);
        OnModelCreatingInvoices(b);
        OnModelCreatingCarts(b);
        OnModelCreatingEmails(b);
        OnModelCreatingReviews(b);
        OnModelCreatingStore(b); // last, so a store can also adjust foundation entities
    }

    partial void OnModelCreatingStore(ModelBuilder b);
}
