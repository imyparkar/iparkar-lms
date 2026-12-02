import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServiceClient } from "@/lib/supabase/admin";
import { certificateAssets } from "./assets";
import { validateCertificateName } from "./name";
import { renderCertificatePdf } from "./pdf";
import { NORDIC_TEMPLATE, renderNordicCertificatePdf } from "./nordic-pdf";
import { breakdown, courseText } from "./courseText";
import { verifyUrl } from "./qr";

/** Private R2 object store: certificates live under certificates/<user id>/<certificate code>.pdf in the study-guides bucket. */
export type CertificateBucket = {
  get(key: string): Promise<{ body: ReadableStream; size: number } | null>;
  put(key: string, value: Uint8Array, opts?: { httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string>; sha256?: string }): Promise<unknown>;
};
export const CERT_PREFIX = "certificates/";
/** Programme codes whose certificates are earned in a free SCORM course (study_certificate_programs.completion_rule = 'scorm'). */
export const SCORM_CERTIFICATE_COURSES = new Set(["SAT"]);
/**
 * The instructor's handwritten signature (transparent PNG), kept in the private bucket rather than in this public
 * repository. Upload it once: `wrangler r2 object put iparkar-study-guides/certificate-assets/signature.png --file signature.png --remote`.
 */
export const SIGNATURE_KEY = "certificate-assets/signature.png";

export async function certificateBucket(): Promise<CertificateBucket | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const b = (env as unknown as { STUDY_GUIDES?: CertificateBucket }).STUDY_GUIDES;
    if (b) return b;
  } catch {
    /* not running on Cloudflare */
  }
  return process.env.NODE_ENV === "development" ? devBucket() : null;
}

/** `next dev` only (no R2 there): an in-memory bucket so the certificate journey can be tried locally. */
function devBucket(): CertificateBucket {
  const g = globalThis as unknown as { __iplDevCertificates?: Map<string, Uint8Array> };
  const store = (g.__iplDevCertificates ??= new Map());
  return {
    async get(key) {
      const v = store.get(key);
      return v ? { body: new Response(v as Uint8Array<ArrayBuffer>).body!, size: v.byteLength } : null;
    },
    async put(key, value) { store.set(key, value); },
  };
}

type Claimed = {
  id: string; course_code?: string; user_id: string; certificate_code: string; name_on_certificate: string; certificate_title: string; short_title: string;
  completed_at: string; hours: number; categories: { businessAcumen: number; waysOfWorking: number; powerSkills: number };
  wording: "hours" | "pdu"; issuer: string; signatory_name: string; signatory_title: string; template: string; statement: string | null;
};
export type IssueResult =
  | { ok: true; certificate_code: string; already: boolean }
  | { ok: false; status: number; error: string; message: string };

const MESSAGES: Record<string, [number, string]> = {
  not_signed_in: [401, "Your session has ended. Sign in again, then generate your certificate."],
  not_offered: [404, "This course doesn't offer a certificate."],
  not_enrolled: [403, "You're not enrolled in this course, so a certificate can't be generated."],
  purchase_required: [403, "A certificate can't be generated for this enrolment: certificates need purchased access, and free-trial or pilot access, an admin grant not marked as certificate-eligible, or a refunded or disputed payment doesn't qualify. Contact us if you think this is wrong."],
  course_incomplete: [403, "Finish every required part of the course first. The certificate unlocks when the whole course is complete."],
  access_expired: [403, "Your course access has ended, so a new certificate can't be generated. Renew access to generate it; certificates already issued stay available."],
  written_incomplete: [403, "Each applied-case answer needs more than 50 words for the certificate. Open the applied cases, expand your shorter answers and submit them again."],
  certificate_revoked: [403, "This certificate has been revoked. Contact support@iparkar.com if you think this is wrong."],
  exam_not_passed: [403, "Pass the final course examination first. The certificate unlocks when you score the pass mark or more."],
  in_progress: [409, "Your certificate is already being generated. Wait a few seconds, then refresh this page."],
  invalid_name: [400, "Use letters, spaces, apostrophes, hyphens and full stops only."],
  signature_missing: [503, "Certificates can't be issued at the moment. Nothing was issued. Please try again later or contact support@iparkar.com."],
  storage_unavailable: [503, "We couldn't save your certificate just now. Nothing was issued. Try again in a minute."],
  render_failed: [500, "We couldn't create the certificate PDF. Nothing was issued. Try again, or contact support@iparkar.com if it keeps happening."],
  save_failed: [503, "We couldn't save your certificate just now. Nothing was issued. Try again in a minute."],
};
const fail = (error: string, message?: string): IssueResult => {
  const [status, m] = MESSAGES[error] ?? [500, "Something went wrong. Try again."];
  return { ok: false, status, error, message: message ?? m };
};

async function sha256Hex(bytes: Uint8Array) {
  const d = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

type Assets = Awaited<ReturnType<typeof certificateAssets>>;

/** Render the PDF for a claimed (or reissued) certificate. `issuedAtISO` is the date of issue printed on it. */
async function renderClaimed(c: Claimed, courseCode: string, issuedAtISO: string, signature: Uint8Array | null, assets: Assets) {
  const code = (c.course_code ?? courseCode).toUpperCase();
  const t = courseText(code);
  return c.template === NORDIC_TEMPLATE ? await renderNordicCertificatePdf({
    name: c.name_on_certificate, certificateNo: c.certificate_code, completionDateISO: c.completed_at, issuedAtISO,
    courseTitle: c.certificate_title, totalHours: Number(c.hours), issuer: c.issuer, signatoryName: c.signatory_name,
    signatoryTitle: c.signatory_title, verifyUrl: verifyUrl(c.certificate_code), timeZone: "UTC",
    bodyLine: t.bodyLine, subtitle: t.subtitle, footnote: t.footnote, accent: t.accent,
    breakdown: breakdown(code, c.categories as unknown as Record<string, number>),
  }, { fonts: { interRegular: assets.fonts.interRegular as Uint8Array, interMedium: assets.fonts.interMedium as Uint8Array,
                serifLight: assets.fonts.frauncesLight }, signature }) : await renderCertificatePdf({
    // Course-template certificates print the date of issue; the PMP template prints the date of completion.
    name: c.name_on_certificate, certificateNo: c.certificate_code,
    completionDateISO: c.template === "course-a4-landscape-v1" ? issuedAtISO : c.completed_at,
    issuedAtISO: c.completed_at, courseTitle: c.certificate_title, courseShortTitle: c.short_title,
    totalHours: Number(c.hours), categories: c.categories, mode: c.wording, issuer: c.issuer,
    instructorName: c.signatory_name, instructorTitle: c.signatory_title, siteLabel: "iparkar.com", timeZone: "UTC",
    template: c.template, statement: c.statement ?? undefined, verifyUrl: verifyUrl(c.certificate_code),
  }, { ...assets, images: { ...assets.images, signature } });
}

async function loadSignature(bucket: CertificateBucket) {
  try {
    const obj = await bucket.get(SIGNATURE_KEY);
    return obj ? new Uint8Array(await new Response(obj.body).arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/**
 * Generate and store a learner's certificate. Eligibility, de-duplication and the certificate code come from the
 * database (study_claim_certificate, run with the learner's own session); the PDF is stored privately before the
 * service role marks it issued, so success is only reported for a saved file. Safe to retry.
 */
export async function issueCertificate(
  supabase: SupabaseClient, courseCode: string, name: unknown, confirm: unknown,
  deps: { bucket?: CertificateBucket | null; service?: Pick<SupabaseClient, "rpc"> } = {},
): Promise<IssueResult> {
  const assets = await certificateAssets();
  const check = validateCertificateName(name, confirm, assets.fonts.serifSemiBold as Uint8Array);
  if (!check.ok) return fail("invalid_name", check.error);

  const bucket = deps.bucket !== undefined ? deps.bucket : await certificateBucket();
  if (!bucket) return fail("storage_unavailable");

  // Issued certificates are permanent, so never issue one without the signature in production.
  const signature = await loadSignature(bucket);
  if (!signature && process.env.NODE_ENV === "production") return fail("signature_missing");

  // Free SCORM courses (e.g. SAT) are claimed against SCORM module results; study courses against their enrolment.
  const claimRpc = SCORM_CERTIFICATE_COURSES.has(courseCode.toUpperCase()) ? "scorm_claim_certificate" : "study_claim_certificate";
  const { data: claim, error } = await supabase.rpc(claimRpc, { p_course_code: courseCode, p_name: check.value });
  if (error || !claim) return fail("save_failed");
  if (!claim.ok) return fail(claim.error);
  if (claim.state === "issued") return { ok: true, certificate_code: claim.certificate.certificate_code, already: true };

  const c = claim.certificate as Claimed;
  const service = deps.service ?? getServiceClient();
  const release = () => service.rpc("service_release_study_certificate_claim", { p_certificate: c.id, p_claim_token: claim.claim_token });
  let pdf: Uint8Array;
  try {
    pdf = await renderClaimed(c, courseCode, new Date().toISOString(), signature, assets);
  } catch {
    await release();
    return fail("render_failed");
  }
  const key = `${CERT_PREFIX}${c.user_id}/${c.certificate_code}.pdf`;
  const sha = await sha256Hex(pdf);
  try {
    await bucket.put(key, pdf, { httpMetadata: { contentType: "application/pdf" }, customMetadata: { certificate: c.certificate_code }, sha256: sha });
  } catch {
    await release();
    return fail("save_failed");
  }
  const { data: fin, error: finErr } = await service.rpc("service_finalize_study_certificate", {
    p_certificate: c.id, p_claim_token: claim.claim_token, p_storage_key: key, p_sha256: sha, p_bytes: pdf.byteLength,
  });
  if (finErr || !fin?.ok) {
    if (!fin || fin.error !== "claim_lost") await release();
    return fail("save_failed");
  }
  return { ok: true, certificate_code: c.certificate_code, already: false };
}

const REISSUE_MESSAGES: Record<string, [number, string]> = {
  forbidden: [403, "Only an administrator can reissue a certificate."],
  reason_required: [400, "Give a reason for the reissue (for example the learner's request)."],
  not_found: [404, "No issued certificate has that code."],
  certificate_revoked: [409, "This certificate is revoked. Reinstate it before reissuing."],
  same_name: [400, "The new name is the same as the name on the certificate."],
  in_progress: [409, "A reissue of this certificate is already running. Wait a minute, then try again."],
};

export type ReissueResult = { ok: true; certificate_code: string; course_code: string; name: string; previous_name: string; email: string | null } | { ok: false; status: number; error: string; message: string };

/**
 * Admin reissue for a name correction (brief §9.3): same certificate code, same completion date and date of issue,
 * new name. The new PDF is stored under a new key (the previous file is kept) and the change is logged in
 * study_certificate_reissues and the audit log. `supabase` must be the admin's own session.
 */
export async function reissueCertificate(
  supabase: SupabaseClient, code: string, name: unknown, confirm: unknown, reason: string,
  deps: { bucket?: CertificateBucket | null; service?: Pick<SupabaseClient, "rpc"> } = {},
): Promise<ReissueResult> {
  const failR = (error: string, message?: string): ReissueResult => {
    const [status, m] = REISSUE_MESSAGES[error] ?? MESSAGES[error] ?? [500, "Something went wrong. Try again."];
    return { ok: false, status, error, message: message ?? m };
  };
  const assets = await certificateAssets();
  const check = validateCertificateName(name, confirm, assets.fonts.serifSemiBold as Uint8Array);
  if (!check.ok) return failR("invalid_name", check.error);
  const bucket = deps.bucket !== undefined ? deps.bucket : await certificateBucket();
  if (!bucket) return failR("storage_unavailable");
  const signature = await loadSignature(bucket);
  if (!signature && process.env.NODE_ENV === "production") return failR("signature_missing");

  const { data: claim, error } = await supabase.rpc("admin_study_reissue_claim", { p_code: code, p_name: check.value, p_reason: reason });
  if (error || !claim) return failR("save_failed");
  if (!claim.ok) return failR(claim.error);
  const c = claim.certificate as Claimed & { issued_at: string; previous_name: string };
  const service = deps.service ?? getServiceClient();
  const release = () => service.rpc("service_release_study_certificate_reissue", { p_certificate: c.id, p_token: claim.claim_token });
  let pdf: Uint8Array;
  try {
    // The date of issue stays the original one; only the name changes.
    pdf = await renderClaimed(c, c.course_code ?? "", c.issued_at, signature, assets);
  } catch {
    await release();
    return failR("render_failed");
  }
  const key = `${CERT_PREFIX}${c.user_id}/${c.certificate_code}-r${claim.reissue}.pdf`;
  const sha = await sha256Hex(pdf);
  try {
    await bucket.put(key, pdf, { httpMetadata: { contentType: "application/pdf" }, customMetadata: { certificate: c.certificate_code, reissue: String(claim.reissue) }, sha256: sha });
  } catch {
    await release();
    return failR("save_failed");
  }
  const { data: fin, error: finErr } = await service.rpc("service_finalize_study_certificate_reissue", {
    p_certificate: c.id, p_token: claim.claim_token, p_storage_key: key, p_sha256: sha, p_bytes: pdf.byteLength,
  });
  if (finErr || !fin?.ok) {
    if (!fin || fin.error !== "claim_lost") await release();
    return failR(fin?.error === "certificate_revoked" ? "certificate_revoked" : "save_failed");
  }
  return { ok: true, certificate_code: c.certificate_code, course_code: c.course_code ?? "", name: c.name_on_certificate,
    previous_name: c.previous_name, email: typeof fin.email === "string" ? fin.email : null };
}
