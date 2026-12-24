import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { markNext } from "@/lib/english/run";

export const dynamic = "force-dynamic";

/** POST {attempt}: marks the next piece of a finished attempt. The browser repeats it until done. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.profile.status !== "active") return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { attempt?: unknown } | null;
  if (typeof body?.attempt !== "string" || !/^[0-9a-f-]{36}$/i.test(body.attempt)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  try {
    const r = await markNext(session.user.id, body.attempt);
    return r ? NextResponse.json(r) : NextResponse.json({ error: "not_ready" }, { status: 409 });
  } catch (e) {
    console.error("english mark", body.attempt, (e as Error).message);
    return NextResponse.json({ error: "marking_failed" }, { status: 503 });
  }
}
