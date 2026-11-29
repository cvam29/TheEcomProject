using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace Ecom.Api.Tests;

[Collection("api")]
public class UploadTests(ApiFactory f)
{
    private static readonly byte[] Png = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");

    private static MultipartFormDataContent Form(byte[] bytes, string name, string type)
    {
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue(type);
        return new MultipartFormDataContent { { file, "file", name } };
    }

    [Fact]
    public async Task Upload_Png_ReturnsUrl_AndBlobExists()
    {
        var o = await f.ClientAs("owner@demo.local");
        var res = await o.PostAsync("/admin/uploads", Form(Png, "a.png", "image/png"));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var url = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("url").GetString()!;
        Assert.EndsWith(".png", url);
        var blob = await new HttpClient().GetAsync(url); // public container, no auth
        Assert.Equal(HttpStatusCode.OK, blob.StatusCode);
        Assert.Equal(Png, await blob.Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task Upload_Exe_400()
    {
        var o = await f.ClientAs("owner@demo.local");
        var exe = new byte[] { 0x4D, 0x5A, 0x90, 0, 3, 0, 0, 0 };
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/admin/uploads", Form(exe, "a.exe", "application/octet-stream"))).StatusCode);
        // claiming image/png does not help: the bytes decide
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/admin/uploads", Form(exe, "a.png", "image/png"))).StatusCode);
    }

    [Fact]
    public async Task Upload_6MB_400()
    {
        var o = await f.ClientAs("owner@demo.local");
        var big = new byte[6 * 1024 * 1024];
        Png.CopyTo(big, 0);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsync("/admin/uploads", Form(big, "big.png", "image/png"))).StatusCode);
    }

    [Fact]
    public async Task Upload_NeedsManagePermission()
    {
        var staff = await f.ClientAs("staff@demo.local");
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PostAsync("/admin/uploads", Form(Png, "a.png", "image/png"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.Anonymous().PostAsync("/admin/uploads", Form(Png, "a.png", "image/png"))).StatusCode);
    }
}
