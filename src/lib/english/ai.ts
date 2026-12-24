import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Cloudflare Workers AI (binding "AI" in wrangler.jsonc; no API key).
 * Speech → whisper-large-v3-turbo. Marking → gpt-oss-120b, with llama-3.3-70b as the fallback.
 */
type AiBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };
const SPEECH = "@cf/openai/whisper-large-v3-turbo";
const MARKER = "@cf/openai/gpt-oss-120b";
const FALLBACK = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

async function binding(): Promise<AiBinding> {
  // Local end-to-end runs only: fixed responses, so the journey can be tried without Cloudflare.
  if (process.env.NODE_ENV !== "production" && process.env.ENGLISH_MOCK_AI === "1") return (await import("./mock-ai")).mockAi;
  const { env } = await getCloudflareContext({ async: true });
  const ai = (env as unknown as { AI?: AiBinding }).AI;
  if (!ai) throw new Error("Workers AI binding is missing");
  return ai;
}

type Whisper = { text?: string; segments?: { start?: number; end?: number; avg_logprob?: number; no_speech_prob?: number }[] };

export async function transcribe(wav: Uint8Array): Promise<{ text: string; confidence: number | null }> {
  const ai = await binding();
  const r = (await ai.run(SPEECH, {
    audio: Buffer.from(wav).toString("base64"), task: "transcribe", language: "en", vad_filter: true, condition_on_previous_text: false,
    // Whisper tidies up speech unless it is shown an untidy example.
    initial_prompt: "Um, er, yes, I am, I think he go there yesterday and, uh, it were very nice.",
  })) as Whisper;
  if (typeof r?.text !== "string") throw new Error("No transcript returned");
  let sum = 0, weight = 0;
  for (const s of r.segments ?? []) {
    if (typeof s.avg_logprob !== "number") continue;
    const w = Math.max(0.1, (s.end ?? 0) - (s.start ?? 0));
    sum += s.avg_logprob * w; weight += w;
  }
  return { text: r.text.trim(), confidence: weight ? Math.round(Math.exp(sum / weight) * 1000) / 1000 : null };
}

/** The text of a reply, whichever of the documented shapes the model uses. */
export function replyText(r: unknown): string {
  if (typeof r === "string") return r;
  const o = (r ?? {}) as Record<string, unknown>;
  if (o.response && typeof o.response === "object") return JSON.stringify(o.response);
  if (typeof o.response === "string") return o.response;
  if (typeof o.output_text === "string" && o.output_text) return o.output_text;
  if (Array.isArray(o.output)) {
    return o.output.filter((x) => x?.type === "message").flatMap((x) => x.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");
  }
  const choice = (o.choices as { message?: { content?: string } }[] | undefined)?.[0];
  return choice?.message?.content ?? "";
}

export function parseJson(text: string): unknown {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("No JSON in the reply");
  return JSON.parse(text.slice(a, b + 1));
}

/** Ask for a JSON object and validate it. Never invents marks: throws if no model gives a valid reply. */
export async function askJson<T>(system: string, user: string, schema: Record<string, unknown>, check: (v: unknown) => T): Promise<T> {
  const ai = await binding();
  const shape = `${system}\n\nReply with one JSON object only, no other text, matching this JSON Schema:\n${JSON.stringify(schema)}`;
  const tries: [string, Record<string, unknown>][] = [
    [MARKER, { instructions: shape, input: user, reasoning: { effort: "medium" } }],
    [MARKER, { instructions: shape, input: user, reasoning: { effort: "low" } }],
    [FALLBACK, { messages: [{ role: "system", content: shape }, { role: "user", content: user }], max_tokens: 3000, temperature: 0.1, response_format: { type: "json_schema", json_schema: schema } }],
  ];
  let last: unknown;
  for (const [model, input] of tries) {
    try { return check(parseJson(replyText(await ai.run(model, input)))); }
    catch (e) { last = e; console.error("english marking", model, (e as Error).message); }
  }
  throw last;
}
