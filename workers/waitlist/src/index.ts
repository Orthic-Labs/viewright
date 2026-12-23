/**
 * ViewRight: Waitlist Worker
 *
 * Captures email signups from viewright.cc in Cloudflare KV and sends an optional Resend
 * confirmation. The worker itself is `@rightkit/waitlist-worker`; this file is ViewRight's
 * configuration only: the allowed origins and the confirmation email.
 *
 * Endpoint:  POST https://api.viewright.cc/waitlist
 * Body:      { "email": "user@example.com", "source"?: "home" | "footer" | "waitlist" }
 *
 * Reading signups (admin-side, via wrangler 3.x; remote is the default, no --remote flag):
 *   npx wrangler kv key list --binding=WAITLIST
 *   npx wrangler kv key get "user@example.com" --binding=WAITLIST --text
 */
import { createWaitlistWorker } from "@rightkit/waitlist-worker";

function confirmationText(): string {
  return [
    "Thanks for joining the ViewRight waitlist.",
    "",
    "ViewRight is a local-first desktop workspace for Markdown, TXT, HTML, DOCX, PDF and images — your files stay on your machine.",
    "",
    "I'll email you when the Windows build is ready to download. No account, no spam — release notes and the download link only.",
    "",
    "— Adrian",
    "viewright.cc",
  ].join("\n");
}

function confirmationHtml(): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>You're on the ViewRight waitlist</title></head>
<body style="margin:0;padding:0;background:#f7f4ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1a1a1a;line-height:1.55;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f7f4ee;padding:40px 16px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e0d6;border-radius:8px;">
<tr><td style="padding:32px 32px 0 32px;"><div style="font-weight:800;font-size:22px;letter-spacing:-0.02em;color:#1a1a1a;">ViewRight</div></td></tr>
<tr><td style="padding:24px 32px 8px 32px;">
<h1 style="font-family:Georgia,serif;font-weight:600;font-size:28px;line-height:1.15;margin:0 0 16px 0;color:#1a1a1a;">You're in.</h1>
<p style="font-size:16px;margin:0 0 16px 0;">Thanks for joining the waitlist.</p>
<p style="font-size:16px;margin:0 0 16px 0;">ViewRight is a local-first desktop workspace for Markdown, TXT, HTML, DOCX, PDF and images — your files stay on your machine.</p>
<p style="font-size:16px;margin:0 0 16px 0;">I'll email you when the Windows build is ready to download. No account, no spam — release notes and the download link only.</p>
</td></tr>
<tr><td style="padding:0 32px 32px 32px;border-top:1px solid #e5e0d6;padding-top:20px;"><p style="font-size:14px;color:#6b665e;margin:0;">— Adrian</p><p style="font-size:14px;color:#6b665e;margin:4px 0 0 0;"><a href="https://viewright.cc" style="color:#6b665e;text-decoration:none;">viewright.cc</a></p></td></tr>
</table>
<p style="font-size:12px;color:#8a8378;max-width:560px;margin:16px auto 0;text-align:center;">You're receiving this because you signed up at viewright.cc. If this wasn't you, ignore this email — we don't add anyone without an explicit signup.</p>
</td></tr></table></body></html>`;
}

export default createWaitlistWorker({
  // A local page is allowed only where the `CF_DEV` variable is "1", which the live worker does not set.
  allowedOrigins: ["https://viewright.cc", "https://www.viewright.cc"],
  email: {
    from: "ViewRight <hello@viewright.cc>",
    replyTo: "hello@viewright.cc",
    subject: "You're on the ViewRight waitlist",
    text: confirmationText(),
    html: confirmationHtml(),
  },
});
