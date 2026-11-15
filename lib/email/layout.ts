// One plain layout for every email Dossier sends, in the same dark style as
// the password reset email set in Supabase: logo, a heading, a few
// paragraphs, at most one button, a quiet footer. Inline styles only, since
// mail apps ignore stylesheets. Everything passed in is escaped.

import { getSiteUrl } from "../helpers/site-url";

export interface EmailContent {
  /** Short line shown in the inbox list after the subject. */
  preview?: string;
  heading: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  /** Small print under the button, e.g. when a link expires. */
  note?: string;
  /** The organization, for the footer: "Dossier by <name>". */
  organization?: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Only http(s) links go into an email. */
function safeUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function footerLine(organization: string | undefined): string {
  const name = organization?.trim();
  return name ? `Dossier by ${name}` : "Dossier";
}

const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function renderEmailHtml(content: EmailContent): string {
  const url = content.button ? safeUrl(content.button.url) : null;
  const sender = escapeHtml(footerLine(content.organization));
  const paragraphs = content.paragraphs
    .map(
      (text) =>
        `<p style="margin:0 0 14px;font-size:14px;line-height:22px;color:#8a8f98;">${escapeHtml(text)}</p>`,
    )
    .join("");
  const button =
    content.button && url
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:10px 0 6px;"><tr><td style="border-radius:8px;background:#f7f8f8;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 20px;font-family:${FONT};font-size:14px;font-weight:500;color:#010102;text-decoration:none;">${escapeHtml(content.button.label)}</a></td></tr></table>`
      : "";
  const fallback =
    content.button && url
      ? `<p style="margin:24px 0 0;padding-top:20px;border-top:1px solid #23252a;font-size:12px;line-height:18px;color:#62666d;">If the button doesn't work, copy this link into your browser:<br><span style="word-break:break-all;color:#8a8f98;">${escapeHtml(url)}</span></p>`
      : "";
  const note = content.note
    ? `<p style="margin:14px 0 0;font-size:13px;line-height:20px;color:#62666d;">${escapeHtml(content.note)}</p>`
    : "";
  // The logo is served by the app, so it only loads from a public address.
  const site = getSiteUrl().replace(/\/$/, "");
  const logo = /^https:\/\//.test(site)
    ? `<img src="${escapeHtml(site)}/logo.png" alt="Dossier" width="40" height="40" style="display:block;width:40px;height:40px;margin:0 auto 28px;">`
    : "";
  const preview = content.preview
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(content.preview)}</div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(content.heading)}</title></head>
<body style="margin:0;padding:0;background:#010102;font-family:${FONT};">
${preview}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#010102;padding:48px 16px;">
<tr><td align="center">
${logo}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#0f1011;border:1px solid #23252a;border-radius:12px;">
<tr><td style="padding:36px 36px 32px;">
<h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;color:#f7f8f8;letter-spacing:-0.025em;">${escapeHtml(content.heading)}</h1>
${paragraphs}${button}${note}${fallback}
</td></tr>
</table>
<p style="margin:24px 0 0;font-size:12px;line-height:18px;color:#62666d;">${sender}</p>
</td></tr>
</table>
</body>
</html>`;
}

/** The same email as plain text, for mail apps that don't show HTML. */
export function renderEmailText(content: EmailContent): string {
  const url = content.button ? safeUrl(content.button.url) : null;
  const lines = [content.heading, "", ...content.paragraphs.flatMap((text) => [text, ""])];
  if (content.button && url) lines.push(`${content.button.label}: ${url}`, "");
  if (content.note) lines.push(content.note, "");
  lines.push(footerLine(content.organization));
  return lines.join("\n");
}
