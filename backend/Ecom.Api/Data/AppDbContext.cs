using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

// M1 changes the base class to an Identity context.
public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options);
