using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

public partial class AppDbContext
{
    public DbSet<Cart> Carts => Set<Cart>();
    public DbSet<CartLine> CartLines => Set<CartLine>();

    private static void OnModelCreatingCarts(ModelBuilder b)
    {
        b.Entity<Cart>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.DiscountCode).HasMaxLength(50);
            e.Property(x => x.StateCode).HasMaxLength(2);
            e.Property(x => x.OrderNumber).HasMaxLength(20);
            e.Property(x => x.Version).IsRowVersion(); // uint maps to xmin
            // One Active cart per customer; a racing first GET loses on this index and re-reads.
            e.HasIndex(x => x.UserId, "IX_Carts_UserId_Active").HasFilter("\"Status\" = 'Active'").IsUnique();
            e.HasIndex(x => x.UpdatedAt); // the clean-up job
            e.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.CartId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<CartLine>(e =>
        {
            e.HasKey(x => new { x.CartId, x.VariantId });
            e.HasOne<ProductVariant>().WithMany().HasForeignKey(x => x.VariantId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}
