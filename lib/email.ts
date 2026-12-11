import "server-only";

/**
 * Branded email through Resend (https://resend.com), sent from the Parterre domain.
 * Off until RESEND_API_KEY and EMAIL_FROM are set in Vercel; callers fall back to a copyable link.
 */
export function emailEnabled() {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function sendEmail(to: string, subject: string, html: string, fromName?: string) {
  const from = process.env.EMAIL_FROM!; // e.g. hello@parterreventures.com
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromName ? `${fromName} <${from}>` : from, to: [to], subject, html }),
  });
  if (!res.ok) throw new Error(`Email failed: ${res.status} ${await res.text()}`);
}

/** The invitation to a venture, in the venture's colour, with the Parterre sign-off. */
export function inviteEmail(opts: { ventureName: string; accent: string; inviter: string; link: string; siteUrl: string }) {
  const { ventureName, accent, inviter, link, siteUrl } = opts;
  const v = esc(ventureName);
  return {
    subject: `${inviter} invited you to ${ventureName}`,
    html: `<!doctype html><html><body style="margin:0;background:#FBFCFB;font-family:Manrope,Helvetica,Arial,sans-serif;color:#1E2A2E">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBFCFB;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #DCE6E3;border-radius:14px">
<tr><td style="height:6px;background:${esc(accent)};border-radius:14px 14px 0 0"></td></tr>
<tr><td style="padding:32px 32px 8px">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#4F5E62;font-weight:600">You're invited</p>
<h1 style="margin:0;font-family:Newsreader,Georgia,serif;font-weight:500;font-size:34px;line-height:1.15;color:#1E2A2E">${v}</h1>
</td></tr>
<tr><td style="padding:12px 32px 8px;font-size:16px;line-height:1.6">
<p style="margin:0 0 14px">${esc(inviter)} has invited you to work on ${v}. Your Project Manager has the plan ready and will guide you through what's next.</p>
<p style="margin:0 0 24px">The button below signs you in and asks you to choose a password.</p>
<a href="${esc(link)}" style="display:inline-block;background:${esc(accent)};color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:10px">Open ${v}</a>
<p style="margin:24px 0 0;font-size:13px;color:#4F5E62">This link works once. If it has expired, ask ${esc(inviter)} for a new one.</p>
</td></tr>
<tr><td style="padding:24px 32px 28px;border-top:1px solid #DCE6E3">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td><img src="${esc(siteUrl)}/icon-192.png" width="28" height="28" alt="" style="display:block;border-radius:7px"></td>
<td style="padding-left:10px;font-family:Newsreader,Georgia,serif;font-size:16px;color:#2F6B67">Parterre Ventures <span style="font-family:Arial,sans-serif;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#4F5E62">&nbsp;·&nbsp; The Studio</span></td>
</tr></table>
</td></tr>
</table></td></tr></table></body></html>`,
  };
}
