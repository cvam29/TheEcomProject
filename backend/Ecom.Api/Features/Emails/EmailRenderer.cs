using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using Ecom.Api.Data;

namespace Ecom.Api.Features.Emails;

public record RenderedEmail(string Subject, string Html, string Text);

/// <summary>One line of a summary box: text on the left (with an optional small note under it), a value on the right.</summary>
public record EmailRow(string Text, string Value = "", string? Note = null, bool Strong = false);
/// <summary>A boxed summary (the items and totals, the delivery address, the money), with an optional label above it.</summary>
public record EmailBox(string? Label, IReadOnlyList<EmailRow> Rows);

/// <summary>
/// What the layout needs besides the template: the store name, the button's URL (no URL, no button), summary boxes, a UPI link, and a
/// subject that replaces the template's (the "Confirm your email" resend).
/// </summary>
public record EmailContext(string StoreName, string? ButtonUrl = null, IReadOnlyList<EmailBox>? Boxes = null, string? UpiLink = null,
    string? Subject = null);

/// <summary>
/// Fills a template into the one shared layout (spec §7.2): store name, heading, message paragraphs, summary boxes, UPI link, button,
/// footer. Staff text and every value are HTML-encoded (the message is plain text, never HTML); unknown placeholders stay as typed.
/// </summary>
public static partial class EmailRenderer
{
    private static readonly string Layout = LoadLayout();

    public static RenderedEmail Render(EmailTemplate t, IReadOnlyDictionary<string, string> values, EmailContext ctx)
    {
        // A header must stay one line, whatever a value or the staff typed.
        var subject = LineBreaks().Replace(Fill(ctx.Subject ?? t.Subject, values, Raw), " ").Trim();
        var heading = Fill(t.Heading, values, Raw);
        // Blank lines split paragraphs; a single line break stays a line break.
        var paragraphs = BlankLine().Split(t.Body.Replace("\r\n", "\n").Trim()).Where(p => p.Length > 0).ToArray();
        var label = string.IsNullOrWhiteSpace(t.ButtonLabel) || string.IsNullOrEmpty(ctx.ButtonUrl) ? null : Fill(t.ButtonLabel.Trim(), values, Raw);
        var boxes = ctx.Boxes ?? [];

        var slots = new Dictionary<string, string>
        {
            ["SUBJECT"] = Enc(subject),
            ["MARK"] = Enc(Initials(ctx.StoreName)),
            ["STORE"] = Enc(ctx.StoreName),
            ["HEADING"] = Enc(heading),
            ["BODY"] = string.Concat(paragraphs.Select(p =>
                $"<p style=\"margin:0 0 12px;\">{string.Join("<br>", p.Split('\n').Select(l => Fill(l.TrimEnd(), values, Enc)))}</p>")),
            ["SUMMARY"] = string.Concat(boxes.Select(BoxHtml)),
            ["UPI"] = ctx.UpiLink is null ? ""
                : $"<p style=\"margin:16px 0 0;\"><a href=\"{Enc(ctx.UpiLink)}\" style=\"color:#1f3a5f;font-weight:600;\">Pay with a UPI app</a></p>",
            ["BUTTON"] = label is null ? ""
                : $"<p style=\"margin:24px 0 0;\"><a href=\"{Enc(ctx.ButtonUrl!)}\" style=\"display:inline-block;background:#f2b33d;color:#1d2433;"
                  + $"text-decoration:none;font-weight:600;padding:10px 18px;border-radius:8px;\">{Enc(label)}</a></p>",
        };
        // One pass, so text that happens to look like a slot is never expanded.
        var html = Slot().Replace(Layout, m => slots.TryGetValue(m.Groups[1].Value, out var v) ? v : m.Value);

        var text = new StringBuilder();
        text.Append(heading).Append("\n\n");
        foreach (var p in paragraphs) text.Append(Fill(p, values, Raw)).Append("\n\n");
        foreach (var b in boxes)
        {
            if (b.Label is not null) text.Append(b.Label).Append('\n');
            foreach (var r in b.Rows)
                text.Append(r.Text).Append(r.Note is null ? "" : $" ({r.Note})").Append(r.Value.Length > 0 ? $": {r.Value}" : "").Append('\n');
            text.Append('\n');
        }
        if (ctx.UpiLink is not null) text.Append("Pay with a UPI app: ").Append(ctx.UpiLink).Append("\n\n");
        if (label is not null) text.Append(label).Append(": ").Append(ctx.ButtonUrl).Append("\n\n");
        text.Append("--\nSent by ").Append(ctx.StoreName).Append(". Reply to this email if you need help.\n");
        return new RenderedEmail(subject, html, text.ToString());
    }

    /// <summary>Fills <c>{{name}}</c> with its value; <paramref name="enc"/> is applied to the literal text and to each value alike.</summary>
    private static string Fill(string template, IReadOnlyDictionary<string, string> values, Func<string, string> enc)
    {
        var sb = new StringBuilder();
        var at = 0;
        foreach (Match m in Placeholder().Matches(template))
        {
            sb.Append(enc(template[at..m.Index]));
            sb.Append(enc(values.TryGetValue(m.Groups[1].Value, out var v) ? v : m.Value));
            at = m.Index + m.Length;
        }
        return sb.Append(enc(template[at..])).ToString();
    }

    private static string BoxHtml(EmailBox b)
    {
        var label = b.Label is null ? "" : $"<p style=\"margin:20px 0 6px;font-size:12px;color:#5b6678;\">{Enc(b.Label)}</p>";
        var rows = string.Concat(b.Rows.Select((r, i) =>
        {
            var cell = $"padding:10px 14px;{(i > 0 ? "border-top:1px solid #e3e6ea;" : "")}{(r.Strong ? "font-weight:600;background:#f7f8fa;" : "")}";
            var note = r.Note is null ? "" : $"<br><span style=\"font-size:12px;color:#5b6678;\">{Enc(r.Note)}</span>";
            return $"<tr><td style=\"{cell}\">{Enc(r.Text)}{note}</td><td align=\"right\" style=\"{cell}white-space:nowrap;vertical-align:top;\">{Enc(r.Value)}</td></tr>";
        }));
        return label + $"<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:{(b.Label is null ? "16px" : "0")} 0 0;"
            + $"border:1px solid #e3e6ea;border-radius:10px;border-collapse:separate;\">{rows}</table>";
    }

    private static string Initials(string name) =>
        string.Concat(name.Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(2).Select(w => char.ToUpperInvariant(w[0])));

    private static string Raw(string s) => s;
    private static string Enc(string s) => WebUtility.HtmlEncode(s);

    private static string LoadLayout()
    {
        using var s = typeof(EmailRenderer).Assembly.GetManifestResourceStream("Emails.EmailLayout.html")
            ?? throw new InvalidOperationException("Embedded Emails.EmailLayout.html is missing");
        return new StreamReader(s).ReadToEnd();
    }

    [GeneratedRegex(@"\{\{(\w+)\}\}")]
    private static partial Regex Placeholder();

    [GeneratedRegex(@"\n[ \t]*\n\s*")]
    private static partial Regex BlankLine();

    [GeneratedRegex(@"[\r\n]+")]
    private static partial Regex LineBreaks();

    [GeneratedRegex("%%([A-Z]+)%%")]
    private static partial Regex Slot();
}
