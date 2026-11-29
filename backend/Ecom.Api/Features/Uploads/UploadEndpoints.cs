using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Ecom.Api.Auth;
using Ecom.Api.Common;

namespace Ecom.Api.Features.Uploads;

public record UploadResult(string Url);

public static class UploadEndpoints
{
    public const int MaxBytes = 5 * 1024 * 1024;

    public static void Map(RouteGroupBuilder admin)
    {
        // Bearer-token API: no cookies, so no antiforgery token to check.
        admin.MapPost("/uploads", async (IFormFile? file, BlobServiceClient blobs, IConfiguration config) =>
        {
            if (file is null || file.Length == 0) return Problems.Invalid("file", "Choose an image to upload");
            if (file.Length > MaxBytes) return Problems.Invalid("file", "Images can be at most 5 MB");
            var head = new byte[12];
            await using var stream = file.OpenReadStream();
            var read = await stream.ReadAtLeastAsync(head, head.Length, throwOnEndOfStream: false);
            if (Sniff(head.AsSpan(0, read)) is not var (ext, type)) return Problems.Invalid("file", "Only JPEG, PNG or WebP images are allowed");
            stream.Position = 0;

            var container = config["Blob:Container"] is { Length: > 0 } c ? c : "media";
            var publicBase = config["Blob:PublicBaseUrl"]?.TrimEnd('/') ?? throw new InvalidOperationException("Blob:PublicBaseUrl is not set");
            var client = blobs.GetBlobContainerClient(container);
            await client.CreateIfNotExistsAsync(PublicAccessType.Blob); // ponytail: one cheap call per upload; cache if uploads get hot
            var name = $"products/{Guid.CreateVersion7():N}.{ext}";
            await client.GetBlobClient(name).UploadAsync(stream, new BlobHttpHeaders { ContentType = type, CacheControl = "public, max-age=31536000, immutable" });
            return Results.Ok(new UploadResult($"{publicBase}/{container}/{name}"));
        }).Produces<UploadResult>().DisableAntiforgery().RequireAuthorization(Permissions.ProductsManage);
    }

    /// <summary>The file's real type from its first bytes; the client's Content-Type is not trusted.</summary>
    private static (string Ext, string Type)? Sniff(ReadOnlySpan<byte> b) =>
        b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF ? ("jpg", "image/jpeg") :
        b.Length >= 8 && b[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }) ? ("png", "image/png") :
        b.Length >= 12 && b[..4].SequenceEqual("RIFF"u8) && b[8..12].SequenceEqual("WEBP"u8) ? ("webp", "image/webp") : null;
}
