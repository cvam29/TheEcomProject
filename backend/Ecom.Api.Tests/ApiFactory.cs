using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Testcontainers.Azurite;
using Testcontainers.PostgreSql;

namespace Ecom.Api.Tests;

public class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string TestApiKey = "test-key";

    private readonly PostgreSqlContainer _pg = new PostgreSqlBuilder("postgres:17").Build();
    private readonly AzuriteContainer _blob = new AzuriteBuilder("mcr.microsoft.com/azure-storage/azurite").Build();

    public async Task InitializeAsync()
    {
        await Task.WhenAll(_pg.StartAsync(), _blob.StartAsync());
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Db", _pg.GetConnectionString());
        builder.UseSetting("Blob:ConnectionString", _blob.GetConnectionString());
        builder.UseSetting("Api:Key", TestApiKey);
        builder.UseSetting("Seed:DemoUsers", "true");
        builder.UseSetting("Store:Currency", "INR");
        builder.UseSetting("Store:PaymentMethods", "COD,BankTransfer");
    }

    /// <summary>Key set, no user.</summary>
    public HttpClient Anonymous()
    {
        var c = CreateClient();
        c.DefaultRequestHeaders.Add("X-Api-Key", TestApiKey);
        return c;
    }

    public HttpClient NoKey() => CreateClient();

    async Task IAsyncLifetime.DisposeAsync()
    {
        await base.DisposeAsync();
        await _pg.DisposeAsync();
        await _blob.DisposeAsync();
    }
}

[CollectionDefinition("api")]
public class ApiCollection : ICollectionFixture<ApiFactory>;
