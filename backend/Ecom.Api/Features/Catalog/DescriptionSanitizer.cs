using AngleSharp.Dom;
using Ganss.Xss;

namespace Ecom.Api.Features.Catalog;

public static class DescriptionSanitizer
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

        // script and style go with their content (KeepChildNodes would otherwise keep it as text)
        s.RemovingTag += (_, e) =>
        {
            if (e.Tag.LocalName is "script" or "style") { e.Cancel = true; e.Tag.Remove(); }
        };
        // href belongs to a[href] only
        s.PostProcessNode += (_, e) =>
        {
            if (e.Node is IElement { LocalName: not "a" } el) el.RemoveAttribute("href");
        };
        // absolute http, https or mailto only: no relative, protocol-relative or fragment links
        s.FilterUrl += (_, e) =>
        {
            var u = e.OriginalUrl.Trim();
            if (u.StartsWith('/') || u.StartsWith('#') || !Uri.TryCreate(u, UriKind.Absolute, out var uri)
                || uri.Scheme is not ("http" or "https" or "mailto")) e.SanitizedUrl = null;
        };
        return s;
    }

    public static string Clean(string html) => string.IsNullOrWhiteSpace(html) ? "" : Sanitizer.Sanitize(html);
}
