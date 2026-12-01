using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Data;
using Ecom.Api.Features.Emails;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.Azurite;
using Testcontainers.PostgreSql;

namespace Ecom.Api.Tests;

public class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string TestApiKey = "test-key";

    /// <summary>The default store: GST-registered (Karnataka), COD + bank transfer + UPI. The e2e stack uses the same values.</summary>
    public static readonly IReadOnlyDictionary<string, string?> Defaults = new Dictionary<string, string?>
    {
        ["Api:Key"] = TestApiKey,
        ["Seed:DemoUsers"] = "true",
        ["Store:Currency"] = "INR",
        ["Store:Gstin"] = "29ABCDE1234F1Z5",
        ["Store:StateCode"] = "29",
        ["Store:LegalName"] = "Demo Store Private Limited",
        ["Store:Address"] = "12 MG Road, Bengaluru, Karnataka 560001",
        ["Store:PaymentMethods"] = "COD,BankTransfer,UPI,Online",
        ["Store:UpiId"] = "demostore@okhdfcbank",
        ["Store:UpiPayee"] = "Demo Store",
        ["Logging:LogLevel:Microsoft.EntityFrameworkCore"] = "Warning", // no SQL in test output
        ["RateLimit:PermitLimit"] = "100000",
        // Emails: links go to the storefront and the admin, never to the API (spec §7.2).
        ["Email:Transport"] = "Log", // no SMTP outside Development must be chosen; tests then swap in MemoryTransport
        ["Store:StorefrontUrl"] = Storefront,
        ["Email:From"] = "Demo Store <orders@example.test>",
        ["Email:CustomerConfirmUrl"] = Storefront + "/account/confirm",
        ["Email:CustomerResetUrl"] = Storefront + "/account/reset",
        ["Email:StaffResetUrl"] = "https://admin.example.test/reset-password",
    };

    public const string Storefront = "https://shop.example.test";

    /// <summary>Every email this API sends (no SMTP in tests).</summary>
    public MemoryTransport Mail { get; } = new();

    private readonly PostgreSqlContainer _pg;
    private readonly AzuriteContainer _blob;
    private readonly IReadOnlyDictionary<string, string?> _settings;
    private readonly bool _ownsContainers;
    private readonly ConcurrentDictionary<(string, string), string> _tokens = new();
    private int _logins;

    public ApiFactory() : this(new PostgreSqlBuilder("postgres:17").Build(),
        new AzuriteBuilder("mcr.microsoft.com/azure-storage/azurite").Build(), Defaults, ownsContainers: true) { }

    private ApiFactory(PostgreSqlContainer pg, AzuriteContainer blob, IReadOnlyDictionary<string, string?> settings, bool ownsContainers)
    {
        _pg = pg;
        _blob = blob;
        _settings = settings;
        _ownsContainers = ownsContainers;
    }

    public async Task InitializeAsync()
    {
        if (_ownsContainers) await Task.WhenAll(_pg.StartAsync(), _blob.StartAsync());
    }

    /// <summary>
    /// A second API on the same containers (same DB) with some settings changed, e.g.
    /// <c>await using var v = f.Variant(new Dictionary&lt;string, string?&gt; { ["Store:Gstin"] = "" });</c>
    /// </summary>
    public ApiFactory Variant(IDictionary<string, string?> overrides)
    {
        var settings = new Dictionary<string, string?>(_settings);
        foreach (var (k, v) in overrides) settings[k] = v;
        return new ApiFactory(_pg, _blob, settings, ownsContainers: false);
    }

    /// <summary>A connection string to a new, empty database on the same Postgres container (migrated on first start).</summary>
    public string FreshDb() =>
        new Npgsql.NpgsqlConnectionStringBuilder(_pg.GetConnectionString()) { Database = $"t_{Guid.NewGuid():N}" }.ConnectionString;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Test"); // migrates + seeds on startup, like Development
        builder.UseSetting("ConnectionStrings:Db", _pg.GetConnectionString());
        builder.UseSetting("Blob:ConnectionString", _blob.GetConnectionString());
        builder.UseSetting("Blob:PublicBaseUrl", new Azure.Storage.Blobs.BlobServiceClient(_blob.GetConnectionString()).Uri.ToString().TrimEnd('/')); // browser-reachable base, like compose
        foreach (var (k, v) in _settings) builder.UseSetting(k, v);
        builder.ConfigureTestServices(s => s.AddSingleton<IEmailTransport>(Mail));
    }

    /// <summary>Key set, no user.</summary>
    public HttpClient Anonymous()
    {
        var c = CreateClient();
        c.DefaultRequestHeaders.Add("X-Api-Key", TestApiKey);
        return c;
    }

    public HttpClient NoKey() => CreateClient();

    public const string DemoPassword = Ecom.Api.Data.Seed.Seeder.DemoPassword;

    /// <summary>Number of <c>/auth/login</c> calls made through <see cref="LoginAsync"/>.</summary>
    public int Logins => _logins;

    /// <summary>POST /auth/login; returns the raw response. Never cached.</summary>
    public Task<HttpResponseMessage> LoginAsync(string email, string password = DemoPassword)
    {
        Interlocked.Increment(ref _logins);
        return Anonymous().PostAsJsonAsync("/auth/login", new { email, password });
    }

    /// <summary>
    /// Key + bearer for the given user (demo password unless given). The access token is cached per user for the
    /// factory's lifetime, so it keeps the permissions it had at first login: after changing that user's roles,
    /// blocking them, etc., use <see cref="LoginAsync"/> + <see cref="WithToken"/> for a fresh token.
    /// </summary>
    public async Task<HttpClient> ClientAs(string email, string password = DemoPassword)
    {
        if (!_tokens.TryGetValue((email, password), out var token))
        {
            var res = await LoginAsync(email, password);
            res.EnsureSuccessStatusCode();
            var body = await res.Content.ReadFromJsonAsync<JsonElement>();
            _tokens[(email, password)] = token = body.GetProperty("accessToken").GetString()!;
        }
        return WithToken(token);
    }

    public HttpClient WithToken(string accessToken)
    {
        var c = Anonymous();
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        return c;
    }

    /// <summary>The user's id, straight from Identity (no paging through /admin/staff).</summary>
    public async Task<Guid> UserIdAsync(string email)
    {
        using var scope = Services.CreateScope();
        var user = await scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>().FindByEmailAsync(email);
        return user?.Id ?? throw new InvalidOperationException($"No user {email}");
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await base.DisposeAsync();
        if (!_ownsContainers) return;
        await _pg.DisposeAsync();
        await _blob.DisposeAsync();
    }
}

[CollectionDefinition("api")]
public class ApiCollection : ICollectionFixture<ApiFactory>;
