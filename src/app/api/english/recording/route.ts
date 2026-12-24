import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getServiceClient } from "@/lib/supabase/admin";
import { recordingStore } from "@/lib/english/run";
import { isWav } from "@/lib/english/wav";

export const dynamic = "force-dynamic";

const ITEM = /^(S2\.([1-9]|10)|S3\.[1-5])$/;
const MAX_BYTES = 2_100_000; // 65 seconds of 16 kHz mono audio

function params(req: NextRequest) {
  const attempt = req.nextUrl.searchParams.get("attempt") ?? "", item = req.nextUrl.searchParams.get("item") ?? "";
  return /^[0-9a-f-]{36}$/i.test(attempt) && ITEM.test(item) ? { attempt: attempt.toLowerCase(), item } : null;
}
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** PUT ?attempt&item (body: WAV): stores one speaking answer privately. */
export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session || session.profile.status !== "active") return fail("not_signed_in", 401);
  const p = params(req);
  if (!p) return fail("bad_request", 400);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return fail("too_large", 413);
  const save = (key: string | null) => getServiceClient().rpc("service_english_save_recording", { p_user: session.user.id, p_attempt: p.attempt, p_item: p.item, p_key: key });

  const { data: open, error } = await save(null); // checks ownership and that the speaking test is open before anything is stored
  if (error) return fail("unavailable", 503);
  if (open !== true) return fail("section_closed", 409);

  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX_BYTES) return fail("too_large", 413);
  if (!isWav(bytes)) return fail("bad_audio", 415);
  const store = await recordingStore();
  if (!store) return fail("unavailable", 503);
  const key = `english-recordings/${session.user.id}/${p.attempt}/${p.item}.wav`;
  try { await store.put(key, bytes, { httpMetadata: { contentType: "audio/wav" } }); } catch { return fail("unavailable", 503); }
  const { data: saved, error: e2 } = await save(key);
  if (e2) return fail("unavailable", 503);
  return saved === true ? NextResponse.json({ ok: true }) : fail("section_closed", 409);
}

/** GET ?attempt&item: plays back a recording once the attempt has been marked (own, or administrator). */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || session.profile.status !== "active") return fail("not_signed_in", 401);
  const p = params(req);
  if (!p) return fail("bad_request", 400);
  const { data: key } = await session.supabase.rpc("english_recording_key", { p_attempt: p.attempt, p_item: p.item });
  const obj = typeof key === "string" ? await (await recordingStore())?.get(key) : null;
  if (!obj) return fail("not_found", 404);
  return new Response(obj.body, { headers: { "Content-Type": "audio/wav", "Content-Length": String(obj.size), "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
