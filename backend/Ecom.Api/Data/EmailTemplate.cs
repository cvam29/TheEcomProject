namespace Ecom.Api.Data;

/// <summary>
/// One of the eight fixed emails (spec §7.2 "Emails"), keyed by <c>EmailKeys</c>. Staff edit the words and the on/off switch; the
/// layout around them is in code. <see cref="Body"/> is plain text (blank lines split paragraphs) and is HTML-encoded when sent.
/// </summary>
public class EmailTemplate
{
    public string Key { get; set; } = "";
    public string Subject { get; set; } = "";
    public string Heading { get; set; } = "";
    public string Body { get; set; } = "";
    /// <summary>Null or blank: no button.</summary>
    public string? ButtonLabel { get; set; }
    public bool IsEnabled { get; set; } = true;

    public const int MaxSubject = 200, MaxHeading = 200, MaxBody = 4000, MaxButton = 60;
}
