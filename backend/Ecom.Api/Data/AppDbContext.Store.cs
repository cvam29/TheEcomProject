using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

// Store forks: put store-only tables here (DbSets + configuration), with their own migrations.
// The template never edits this file, so upstream merges don't conflict on it (spec §7.1).
public partial class AppDbContext
{
    partial void OnModelCreatingStore(ModelBuilder b)
    {
    }
}
