using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

public partial class AppDbContext
{
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<InvoiceSequence> InvoiceSequences => Set<InvoiceSequence>();

    private static void OnModelCreatingInvoices(ModelBuilder b)
    {
        b.Entity<Invoice>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Number).HasMaxLength(16);
            e.Property(x => x.FinancialYear).HasMaxLength(5);
            e.Property(x => x.SupplierLegalName).HasMaxLength(200);
            e.Property(x => x.SupplierAddress).HasMaxLength(500);
            e.Property(x => x.SupplierGstin).HasMaxLength(15);
            e.Property(x => x.SupplierStateCode).HasMaxLength(2);
            foreach (var p in new[] { nameof(Invoice.TaxableTotal), nameof(Invoice.CgstTotal), nameof(Invoice.SgstTotal), nameof(Invoice.IgstTotal), nameof(Invoice.Total) })
                e.Property(p).HasColumnType("numeric(12,2)");
            e.HasIndex(x => x.Number).IsUnique();
            // One tax invoice or receipt per order; credit notes are extra rows.
            e.HasIndex(x => x.OrderId).IsUnique().HasFilter("\"Kind\" <> 'CreditNote'");
            e.HasOne<Order>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
        });
        // Lower-case names so the numbering upsert reads exactly as in the spec.
        b.Entity<InvoiceSequence>(e =>
        {
            e.ToTable("invoice_sequences");
            e.HasKey(x => x.Series);
            e.Property(x => x.Series).HasColumnName("series").HasMaxLength(10);
            e.Property(x => x.Next).HasColumnName("next");
        });
    }
}
