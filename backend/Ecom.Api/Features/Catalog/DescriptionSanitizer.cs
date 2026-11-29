using System.Text.RegularExpressions;
using Ganss.Xss;

namespace Ecom.Api.Features.Catalog;

public static partial class DescriptionSanitizer
{
    private static readonly HtmlSanitizer Sanitizer = Build();

    private static HtmlSanitizer Build()
    {
        var s = new HtmlSanitizer { KeepChildNodes = true, AllowDataAttributes = false }; // disallowed tags go, their text stays
        s.AllowedTags.Clear();
        foreach (var t in new[] { "p", "br", "strong", "b", "em", "i", "h3", "ul", "ol", "li", "a" }) s.AllowedTags.Add(t);
        s.AllowedAttributes.Clear();
        s.AllowedAttributes.Add("href");
        s.AllowedSchemes.Clear();
        foreach (var x in new[] { "http", "https", "mailto" }) s.AllowedSchemes.Add(x);
        s.AllowedCssProperties.Clear();
        s.AllowedClasses.Clear();
        return s;
    }

    public static string Clean(string html) =>
        string.IsNullOrWhiteSpace(html) ? "" : Sanitizer.Sanitize(ScriptOrStyle().Replace(html, ""));

    // script and style lose their content too (KeepChildNodes would otherwise keep it as text)
    [GeneratedRegex("<(script|style)\\b[^>]*>.*?(</\\1\\s*>|$)", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex ScriptOrStyle();
}
