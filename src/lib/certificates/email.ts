import "server-only";
import { emailBinding } from "@/lib/invoices/send";
import { SELLER } from "@/lib/invoices/pdf";
import { SITE_URL } from "@/lib/env";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Course names for the email; the certificate itself carries the full title. */
const COURSE_NAME: Record<string, string> = {
  "CIH-SPS": "CIH Self Paced Study Course", "ASP-SPS": "ASP® Exam Prep Course", "CSP-SPS": "CSP® Exam Prep Course",
  "PMP-SPS": "PMP® Exam Prep Course", SAT: "Systematic Approach to Training (SAT)",
};

/**
 * Tells the learner their certificate is ready, with a link to the dashboard (no attachment; brief §9.3).
 * Sent through the same Cloudflare Email Service binding as invoices. Never throws: issuance has already succeeded.
 */
export async function sendCertificateEmail(m: { to: string; name: string; course: string; code: string }): Promise<void> {
  try {
    const email = await emailBinding();
    if (!email) { console.warn("certificate email skipped: EMAIL binding not available"); return; }
    const course = COURSE_NAME[m.course] ?? m.course;
    const base = SITE_URL.replace(/\/$/, "");
    const dashboard = `${base}/dashboard`;
    const verify = `https://iparkar.com/verify/?id=${encodeURIComponent(m.code)}`;
    const hello = m.name ? `Hello ${m.name},` : "Hello,";
    const body = [
      `Congratulations on completing the ${course}. Your iParkar Learning certificate of completion (${m.code}) has been issued.`,
      `Download it any time from your dashboard: ${dashboard}`,
      `Anyone can check it at ${verify}`,
    ];
    const text = [hello, "", ...body, "", "If you have any questions, reply to this email or write to support@iparkar.com.", "", "iParkar Learning", "https://iparkar.com"].join("\n");
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#10122a">`
      + `<p>${esc(hello)}</p>`
      + `<p>Congratulations on completing the ${esc(course)}. Your iParkar Learning certificate of completion (<strong>${esc(m.code)}</strong>) has been issued.</p>`
      + `<p><a href="${esc(dashboard)}" style="display:inline-block;background:#0075de;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">Download your certificate</a></p>`
      + `<p>Anyone can check it at <a href="${esc(verify)}">iparkar.com/verify</a>.</p>`
      + `<p>If you have any questions, reply to this email or write to <a href="mailto:support@iparkar.com">support@iparkar.com</a>.</p>`
      + `<p>iParkar Learning<br><a href="https://iparkar.com">iparkar.com</a></p></div>`;
    const from = process.env.CERTIFICATE_FROM_EMAIL || process.env.INVOICE_FROM_EMAIL || SELLER.email;
    const r = await email.send({
      from: { email: from, name: SELLER.name }, to: m.name ? { email: m.to, name: m.name } : m.to,
      replyTo: { email: SELLER.email, name: SELLER.name },
      subject: `Your ${course} certificate of completion`, text, html,
    });
    console.log("certificate emailed", m.code, r.messageId);
  } catch (e) {
    console.error("certificate email", m.code, e);
  }
}

/**
 * Tells the learner their certificate was reissued with a corrected name: same certificate number, new PDF on the
 * dashboard. No attachment. Never throws: the reissue has already succeeded.
 */
export async function sendCertificateReissueEmail(m: { to: string; name: string; course: string; code: string }): Promise<boolean> {
  try {
    const email = await emailBinding();
    if (!email) { console.warn("certificate reissue email skipped: EMAIL binding not available"); return false; }
    const course = COURSE_NAME[m.course] ?? m.course;
    const base = SITE_URL.replace(/\/$/, "");
    const dashboard = `${base}/dashboard`;
    const verify = `https://iparkar.com/verify/?id=${encodeURIComponent(m.code)}`;
    const hello = `Hello ${m.name},`;
    const lines = [
      `Your ${course} certificate of completion (${m.code}) has been reissued with the name corrected to: ${m.name}.`,
      "The certificate number, completion date and date of issue are unchanged. Please download the new copy and use it in place of the earlier one.",
    ];
    const text = [hello, "", ...lines, "", `Download it from your dashboard: ${dashboard}`, `Anyone can check it at ${verify}`, "",
      "If anything on it is still not right, reply to this email or write to support@iparkar.com.", "", "iParkar Learning", "https://iparkar.com"].join("\n");
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#10122a">`
      + `<p>${esc(hello)}</p>`
      + `<p>Your ${esc(course)} certificate of completion (<strong>${esc(m.code)}</strong>) has been reissued with the name corrected to: <strong>${esc(m.name)}</strong>.</p>`
      + `<p>${esc(lines[1])}</p>`
      + `<p><a href="${esc(dashboard)}" style="display:inline-block;background:#0075de;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">Download your certificate</a></p>`
      + `<p>Anyone can check it at <a href="${esc(verify)}">iparkar.com/verify</a>.</p>`
      + `<p>If anything on it is still not right, reply to this email or write to <a href="mailto:support@iparkar.com">support@iparkar.com</a>.</p>`
      + `<p>iParkar Learning<br><a href="https://iparkar.com">iparkar.com</a></p></div>`;
    const from = process.env.CERTIFICATE_FROM_EMAIL || process.env.INVOICE_FROM_EMAIL || SELLER.email;
    const r = await email.send({
      from: { email: from, name: SELLER.name }, to: { email: m.to, name: m.name },
      replyTo: { email: SELLER.email, name: SELLER.name },
      subject: `Your ${course} certificate has been reissued`, text, html,
    });
    console.log("certificate reissue emailed", m.code, r.messageId);
    return true;
  } catch (e) {
    console.error("certificate reissue email", m.code, e);
    return false;
  }
}
