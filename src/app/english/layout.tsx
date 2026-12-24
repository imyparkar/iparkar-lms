import { IdleLogout } from "@/components/shell/IdleLogout";

/** The test itself has no app header. An open section reports activity, so only idle breaks sign the learner out. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <><IdleLogout />{children}</>;
}
