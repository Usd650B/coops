import type { EmailMessage } from "@/lib/email";

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(opts: { subject: string; lines: string[]; cta: { label: string; url: string } }): Omit<EmailMessage, "to"> {
  const text = [...opts.lines, "", `${opts.cta.label}: ${opts.cta.url}`].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#F7F5F0;font-family:Arial,Helvetica,sans-serif;color:#0B0F1A">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
  <table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;padding:32px">
  <tr><td style="font-size:20px;font-weight:bold;padding-bottom:16px">Coops</td></tr>
  ${opts.lines.map((l) => `<tr><td style="font-size:16px;line-height:1.6;padding-bottom:12px">${escape(l)}</td></tr>`).join("")}
  <tr><td style="padding:12px 0 8px"><a href="${escape(opts.cta.url)}" style="display:inline-block;background:#0B0F1A;color:#F7F5F0;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${escape(opts.cta.label)}</a></td></tr>
  </table></td></tr></table></body></html>`;
  return { subject: opts.subject, html, text };
}

export function invoiceIssuedEmail(o: { orgName: string; number: string; total: string; due: string; url: string }) {
  return layout({
    subject: `Coops invoice ${o.number} for ${o.orgName}`,
    lines: [`Invoice ${o.number} for ${o.orgName} is ready.`, `Amount due: ${o.total}, by ${o.due}.`, "You can pay by card or mobile money."],
    cta: { label: "View and pay", url: o.url },
  });
}

export function paymentReceivedEmail(o: { orgName: string; number: string; amount: string; url: string }) {
  return layout({
    subject: `Payment received for ${o.number}`,
    lines: [`We received ${o.amount} for invoice ${o.number} (${o.orgName}). Thank you.`],
    cta: { label: "View invoice", url: o.url },
  });
}

export function billingStatusEmail(o: { orgName: string; status: "past_due" | "suspended"; url: string }) {
  const lines =
    o.status === "past_due"
      ? [`An invoice for ${o.orgName} is past its due date.`, "Calls are still being audited. Please pay to avoid a pause."]
      : [`An invoice for ${o.orgName} is long overdue, so new calls are no longer being audited.`, "Auditing resumes as soon as it is paid."];
  return layout({
    subject: o.status === "past_due" ? `Coops invoice overdue for ${o.orgName}` : `Coops auditing paused for ${o.orgName}`,
    lines,
    cta: { label: "Go to billing", url: o.url },
  });
}
