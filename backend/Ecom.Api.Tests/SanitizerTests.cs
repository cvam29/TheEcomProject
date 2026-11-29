using Ecom.Api.Features.Catalog;

namespace Ecom.Api.Tests;

public class SanitizerTests
{
    [Fact]
    public void Clean_RemovesScriptHandlersImgAndJavascriptHref_KeepsAllowedTags()
    {
        var html = "<p onclick=\"x()\">Hi <strong>there</strong><script>alert(1)</script><img src=x onerror=y> " +
                   "<a href=\"javascript:alert(1)\">bad</a> <a href=\"https://ok.example/p\">ok</a> <a href=\"mailto:a@b.c\">m</a>" +
                   "<style>p{}</style><h3>T</h3><ul><li>one</li></ul><ol><li>two</li></ol><em>e</em><i>i</i><b>b</b><br><div class=\"c\">kept text</div></p>";
        var clean = DescriptionSanitizer.Clean(html);
        Assert.DoesNotContain("onclick", clean);
        Assert.DoesNotContain("script", clean);
        Assert.DoesNotContain("alert", clean);
        Assert.DoesNotContain("<img", clean);
        Assert.DoesNotContain("javascript:", clean);
        Assert.DoesNotContain("<style", clean);
        Assert.DoesNotContain("p{}", clean);
        Assert.DoesNotContain("<div", clean);
        Assert.Contains("kept text", clean);
        Assert.Contains("<strong>there</strong>", clean);
        Assert.Contains("href=\"https://ok.example/p\"", clean);
        Assert.Contains("href=\"mailto:a@b.c\"", clean);
        foreach (var tag in new[] { "<h3>", "<ul>", "<ol>", "<li>", "<em>", "<i>", "<b>", "<br>" }) Assert.Contains(tag, clean);
    }

    [Fact]
    public void Clean_EmptyOrNull_ReturnsEmpty() => Assert.Equal("", DescriptionSanitizer.Clean(""));

    [Theory]
    [InlineData("<p>a<script>alert(1)</script>b</p>", "alert")]
    [InlineData("<p>a<SCRIPT type=x>alert(1)</SCRIPT>b</p>", "alert")]
    [InlineData("<p>a<style>body{color:red}</style>b</p>", "body{")]
    [InlineData("<p>a<script>one</script>b<script>two</script></p>", "one")]
    [InlineData("<p>a<div><script>alert(1)</script></div>b</p>", "alert")]
    public void Clean_ScriptAndStyleLoseTheirContent(string html, string leaked)
    {
        var clean = DescriptionSanitizer.Clean(html);
        Assert.DoesNotContain(leaked, clean);
        Assert.Contains("b", clean);
    }

    // The HTML5 parser reads "<scr<script>" as one unknown tag named "scr<script", so no script element exists; what is left
    // is inert escaped text. The old regex pre-pass rebuilt a real <script> from this input; it must not come back.
    [Theory]
    [InlineData("<p>a<scr<script>x</script>ipt>alert(1)</script>b</p>")]
    [InlineData("<p>a<sty<style>x</style>le>body{color:red}</style>b</p>")]
    public void Clean_NestedScriptTricks_LeaveNoTags(string html)
    {
        var clean = DescriptionSanitizer.Clean(html);
        Assert.DoesNotContain("<script", clean, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<style", clean, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<scr", clean, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<sty", clean, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Clean_HrefOnlyOnAnchors()
    {
        var clean = DescriptionSanitizer.Clean("<p href=\"https://e.x\">t</p><li href=\"https://e.x\">l</li><a href=\"https://ok.example\">a</a>");
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(clean, "href="));
        Assert.Contains("<a href=\"https://ok.example\">a</a>", clean);
    }

    [Theory]
    [InlineData("//evil.example/x")]
    [InlineData("/rel/path")]
    [InlineData("#top")]
    [InlineData("rel.html")]
    [InlineData("JaVaScRiPt:alert(1)")]
    [InlineData("data:text/html,x")]
    public void Clean_OnlyAbsoluteHttpHttpsMailtoHrefs(string href)
    {
        var clean = DescriptionSanitizer.Clean($"<a href=\"{href}\">link text</a>");
        Assert.DoesNotContain("href", clean);
        Assert.Contains("link text", clean);
    }
}
