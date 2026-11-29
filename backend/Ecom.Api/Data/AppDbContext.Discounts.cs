using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

public partial class AppDbContext
{
    public DbSet<Discount> Discounts => Set<Discount>();

    private static void OnModelCreatingDiscounts(ModelBuilder b) =>
        b.Entity<Discount>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(50);
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.Value).HasColumnType("numeric(12,2)");
            e.Property(x => x.MinSubtotal).HasColumnType("numeric(12,2)");
            e.Property(x => x.Version).IsRowVersion(); // uint maps to xmin
            e.HasIndex(x => x.Code).IsUnique();
        });
}
