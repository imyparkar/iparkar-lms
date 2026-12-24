import { Pill } from "@/components/ui/Pill";
import type { Grade } from "@/lib/english/types";

export const GradePill = ({ grade }: { grade: Grade }) => <Pill tone={grade === "Fail" ? "peach" : grade === "Pass" ? "sky" : "strong"}>{grade}</Pill>;
