using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

public partial class AppDbContext
{
    public DbSet<EmailTemplate> EmailTemplates => Set<EmailTemplate>();

    private static void OnModelCreatingEmails(ModelBuilder b) =>
        b.Entity<EmailTemplate>(e =>
        {
            e.HasKey(x => x.Key);
            e.Property(x => x.Key).HasMaxLength(40);
            e.Property(x => x.Subject).HasMaxLength(EmailTemplate.MaxSubject);
            e.Property(x => x.Heading).HasMaxLength(EmailTemplate.MaxHeading);
            e.Property(x => x.Body).HasMaxLength(EmailTemplate.MaxBody);
            e.Property(x => x.ButtonLabel).HasMaxLength(EmailTemplate.MaxButton);
        });
}
