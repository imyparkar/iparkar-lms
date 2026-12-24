import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { EnglishTest } from "@/components/english/EnglishTest";
import type { AttemptState } from "@/lib/english/types";

export const metadata = { title: "English test" };
export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ attempt: string }> }) {
  const { attempt } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(attempt)) notFound();
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("english_get", { p_attempt: attempt });
  if (!data) notFound();
  const state = data as AttemptState;
  if (state.status === "complete") redirect(`/english/result/${attempt}`);
  return <EnglishTest initial={state} />;
}
