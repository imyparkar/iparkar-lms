"use server";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth/session";

export async function startEnglishTest(form: FormData) {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("english_start", { p_test: String(form.get("test") ?? "") });
  if (error || !data) redirect(`/english?error=${error?.message === "daily_limit" ? "daily_limit" : "start"}`);
  redirect(`/english/${data}`);
}

export async function startEnglishModule(form: FormData) {
  const { supabase } = await requireUser();
  const test = String(form.get("test") ?? ""), section = String(form.get("section") ?? "");
  const { data, error } = await supabase.rpc("english_start_module", { p_test: test, p_section: section, p_timed: form.get("timer") !== "off" });
  if (error || !data) redirect(`/english/practice?error=${error?.message === "daily_limit" ? "daily_limit" : "start"}`);
  redirect(`/english/${data}`);
}

export async function importEnglishTest(form: FormData) {
  const { supabase } = await requireAdmin();
  const file = form.get("file");
  let test: unknown;
  try { test = JSON.parse(await (file as File).text()); } catch { redirect("/admin/english?error=That+file+isn%27t+a+test+file."); }
  const { data, error } = await supabase.rpc("admin_english_import", { p: test });
  redirect(error || !data?.ok ? "/admin/english?error=The+test+couldn%27t+be+loaded.+Check+the+file." : "/admin/english?notice=Test+loaded.");
}

export async function setEnglishStatus(form: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_english_set_status", { p_test: String(form.get("test") ?? ""), p_status: String(form.get("status") ?? "") });
  redirect(error ? "/admin/english?error=The+status+couldn%27t+be+changed." : "/admin/english?notice=Status+changed.");
}
