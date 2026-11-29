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
}
