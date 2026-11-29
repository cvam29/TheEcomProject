using System.Security.Claims;
using Ecom.Api.Auth;
using Ecom.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Emails;

public record EmailTemplateItem(string Key, string Name, string SentWhen, string Subject, bool IsEnabled);
public record EmailTemplateDetail(string Key, string Name, string SentWhen, string Subject, string Heading, string Body, string? ButtonLabel,
    bool IsEnabled, string[] Placeholders);
public record EmailTemplateRequest(string? Subject, string? Heading, string? Body, string? ButtonLabel, bool? IsEnabled);
public record EmailContentRequest(string? Subject, string? Heading, string? Body, string? ButtonLabel);
public record TestSent(string To);

/// <summary>
/// /admin/email-templates (settings.manage): list, read, edit, preview and test send (spec §7.2 "Emails", §7.3). The eight emails are
/// fixed: no create or delete. Preview and test send fill the words (from the request, else the saved ones) with a sample order.
/// </summary>
public static class EmailTemplateEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/email-templates").RequireAuthorization(Permissions.SettingsManage);

        g.MapGet("/", async (AppDbContext db) =>
        {
            var rows = await db.EmailTemplates.AsNoTracking().ToDictionaryAsync(t => t.Key);
            return EmailKeys.All.Where(d => rows.ContainsKey(d.Key))
                .Select(d => new EmailTemplateItem(d.Key, d.Name, d.SentWhen, rows[d.Key].Subject, rows[d.Key].IsEnabled)).ToList();
        });

        g.MapGet("/{key}", async (string key, AppDbContext db) =>
            await Load(db, key) is { } t ? Results.Ok(Detail(t)) : Results.NotFound()).Produces<EmailTemplateDetail>();

        g.MapPut("/{key}", async (string key, EmailTemplateRequest req, AppDbContext db) =>
        {
            var errors = new Dictionary<string, string[]>();
            var c = Validate(new EmailContentRequest(req.Subject, req.Heading, req.Body, req.ButtonLabel), errors);
            if (req.IsEnabled is null) errors["isEnabled"] = ["Required"];
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await db.EmailTemplates.FirstOrDefaultAsync(t => t.Key == key) is not { } t) return Results.NotFound();
            (t.Subject, t.Heading, t.Body, t.ButtonLabel, t.IsEnabled) = (c.Subject!, c.Heading!, c.Body!, c.ButtonLabel, req.IsEnabled!.Value);
            await db.SaveChangesAsync();
            return Results.Ok(Detail(t));
        }).Produces<EmailTemplateDetail>();

        g.MapPost("/{key}/preview", async (string key, EmailContentRequest req, AppDbContext db, Emails emails) =>
        {
            var errors = new Dictionary<string, string[]>();
            var c = Validate(req, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await Load(db, key) is not { } t) return Results.NotFound();
            var (values, ctx) = emails.Sample(key);
            return Results.Ok(EmailRenderer.Render(With(t, c), values, ctx));
        }).Produces<RenderedEmail>();

        // To the caller's own address, even while the template is off; a failed send is reported (502), unlike a real event's.
        g.MapPost("/{key}/test", async (string key, EmailContentRequest? req, ClaimsPrincipal me, AppDbContext db, UserManager<AppUser> users,
            Emails emails, ILogger<Emails> log) =>
        {
            var errors = new Dictionary<string, string[]>();
            var c = req is null ? null : Validate(req, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await Load(db, key) is not { } t) return Results.NotFound();
            var to = (await users.GetUserAsync(me))?.Email;
            if (to is null) return Results.Unauthorized();
            var (values, ctx) = emails.Sample(key);
            try { await emails.SendAsync(c is null ? t : With(t, c), to, values, ctx); }
            catch (Exception ex)
            {
                log.LogError(ex, "Test email {Key} to {To} was not sent", key, to);
                return Results.Problem(statusCode: StatusCodes.Status502BadGateway, title: "The email couldn't be sent. Check the SMTP settings and try again.",
                    extensions: new Dictionary<string, object?> { ["code"] = "send_failed" });
            }
            return Results.Ok(new TestSent(to));
        }).Produces<TestSent>();
    }

    private static Task<EmailTemplate?> Load(AppDbContext db, string key) => db.EmailTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Key == key);

    private static EmailTemplateDetail Detail(EmailTemplate t)
    {
        var d = EmailKeys.Find(t.Key)!;
        return new(t.Key, d.Name, d.SentWhen, t.Subject, t.Heading, t.Body, t.ButtonLabel, t.IsEnabled, d.Placeholders);
    }

    private static EmailTemplate With(EmailTemplate t, EmailContentRequest c) =>
        new() { Key = t.Key, Subject = c.Subject!, Heading = c.Heading!, Body = c.Body!, ButtonLabel = c.ButtonLabel, IsEnabled = t.IsEnabled };

    /// <summary>Trimmed; subject, heading and message required; a blank button label is null (no button).</summary>
    private static EmailContentRequest Validate(EmailContentRequest r, Dictionary<string, string[]> errors)
    {
        string? Text(string? v, string field, int max, bool required)
        {
            var t = v?.Trim() ?? "";
            if (t.Length == 0) { if (required) errors[field] = ["Required"]; return required ? "" : null; }
            if (t.Length > max) errors[field] = [$"At most {max} characters"];
            return t;
        }
        return new(Text(r.Subject, "subject", EmailTemplate.MaxSubject, true), Text(r.Heading, "heading", EmailTemplate.MaxHeading, true),
            Text(r.Body, "body", EmailTemplate.MaxBody, true), Text(r.ButtonLabel, "buttonLabel", EmailTemplate.MaxButton, false));
    }
}
