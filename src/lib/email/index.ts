import "server-only";
import { Resend } from "resend";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export type EmailMessage = { to: string; subject: string; html: string; text: string };

/**
 * Sends a transactional email through Resend. Without RESEND_API_KEY (local dev) the message
 * is logged instead, so invite links are still usable from the terminal.
 */
export async function sendEmail(message: EmailMessage): Promise<{ ok: boolean }> {
  const env = serverEnv();
  if (!env.RESEND_API_KEY) {
    logger.info("email.dev_outbox", { to: message.to, subject: message.subject, text: message.text });
    return { ok: true };
  }
  const resend = new Resend(env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to: message.to,
    subject: message.subject,
    html: message.html,
    text: message.text,
  });
  if (error) {
    logger.error("email.send_failed", { subject: message.subject, err: error.message });
    return { ok: false };
  }
  return { ok: true };
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function inviteEmail(opts: { orgName: string; inviterName: string; roleLabel: string; url: string; expiresDays: number }): Omit<EmailMessage, "to"> {
  const subject = `${opts.inviterName} invited you to ${opts.orgName} on Coops`;
  const text = [
    `${opts.inviterName} invited you to join ${opts.orgName} on Coops as ${opts.roleLabel}.`,
    ``,
    `Accept the invitation: ${opts.url}`,
    ``,
    `This link expires in ${opts.expiresDays} days. If you weren't expecting it, you can ignore this email.`,
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#F7F5F0;font-family:Arial,Helvetica,sans-serif;color:#0B0F1A">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
  <table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;padding:32px">
  <tr><td style="font-size:20px;font-weight:bold;padding-bottom:16px">Coops</td></tr>
  <tr><td style="font-size:16px;line-height:1.6;padding-bottom:24px">
  <strong>${escape(opts.inviterName)}</strong> invited you to join <strong>${escape(opts.orgName)}</strong> as <strong>${escape(opts.roleLabel)}</strong>.
  </td></tr>
  <tr><td style="padding-bottom:24px"><a href="${escape(opts.url)}" style="display:inline-block;background:#0B0F1A;color:#F7F5F0;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Accept invitation</a></td></tr>
  <tr><td style="font-size:13px;color:#5B5F6B;line-height:1.6">This link expires in ${opts.expiresDays} days. If you weren't expecting it, ignore this email.</td></tr>
  </table></td></tr></table></body></html>`;
  return { subject, html, text };
}
