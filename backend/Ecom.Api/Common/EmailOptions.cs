namespace Ecom.Api.Common;

/// <summary>
/// Section <c>Email</c> (spec §7.2 "Emails"). SMTP when <see cref="SmtpOptions.Host"/> is set, the log otherwise. Every link in an
/// email goes to the storefront or the admin (these URLs and <c>Store:StorefrontUrl</c>), never to the API.
/// </summary>
public class EmailOptions
{
    /// <summary>The sender, e.g. <c>Demo Store &lt;orders@demostore.in&gt;</c>. Without a display name the store name is used.</summary>
    public string? From { get; set; }
    public SmtpOptions Smtp { get; set; } = new();
    /// <summary>The admin's reset page; <c>?email=&amp;code=</c> is appended.</summary>
    public string? StaffResetUrl { get; set; }
    /// <summary>The storefront's reset page; <c>?email=&amp;code=</c> is appended.</summary>
    public string? CustomerResetUrl { get; set; }
    /// <summary>The storefront's confirm page; <c>?userId=&amp;code=</c> is appended. It calls <c>/auth/confirmEmail</c> server-side.</summary>
    public string? CustomerConfirmUrl { get; set; }

    public class SmtpOptions
    {
        public string? Host { get; set; }
        public int Port { get; set; } = 587;
        public string? User { get; set; }
        public string? Password { get; set; }
        /// <summary>TLS on connect for port 465, STARTTLS otherwise. Off only for a local catcher such as Mailpit.</summary>
        public bool UseTls { get; set; } = true;
    }
}
