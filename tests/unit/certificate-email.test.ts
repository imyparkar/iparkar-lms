import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const send = vi.fn(async () => ({ messageId: "m1" }));
let binding: { send: typeof send } | null = { send };
vi.mock("@/lib/invoices/send", () => ({ emailBinding: async () => binding }));

import { sendCertificateReissueEmail } from "@/lib/certificates/email";

describe("certificate reissue email", () => {
  it("tells the learner the corrected name, unchanged number and dashboard link, with no attachment", async () => {
    binding = { send };
    const ok = await sendCertificateReissueEmail({ to: "amira@example.test", name: "Amira <Haddad>", course: "CIH-SPS", code: "IPL-CIHS-AAAA-BBBB" });
    expect(ok).toBe(true);
    const msg = (send.mock.calls[0] as unknown[])[0] as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(msg.to).toEqual({ email: "amira@example.test", name: "Amira <Haddad>" });
    expect(msg.subject).toBe("Your CIH Self Paced Study Course certificate has been reissued");
    expect(msg.text).toContain("(IPL-CIHS-AAAA-BBBB) has been reissued with the name corrected to: Amira <Haddad>.");
    expect(msg.text).toContain("completion date and date of issue are unchanged");
    expect(msg.text).toMatch(/\/dashboard/);
    expect(msg.html).toContain("Amira &lt;Haddad&gt;");
    expect(msg.html).not.toContain("<Haddad>");
    expect(msg).not.toHaveProperty("attachments");
  });
  it("reports false (and never throws) when email is unavailable or sending fails", async () => {
    binding = null;
    expect(await sendCertificateReissueEmail({ to: "a@example.test", name: "A B", course: "CIH-SPS", code: "IPL-CIHS-AAAA-BBBB" })).toBe(false);
    binding = { send: vi.fn(async () => { throw new Error("down"); }) };
    expect(await sendCertificateReissueEmail({ to: "a@example.test", name: "A B", course: "CIH-SPS", code: "IPL-CIHS-AAAA-BBBB" })).toBe(false);
  });
});
