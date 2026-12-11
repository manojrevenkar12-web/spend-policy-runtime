import type { ClauseView } from "@/shared/types";

export type Status = "clean" | "tests" | "crosscheck" | "missed";
export function statusOf(c: ClauseView): Status {
  if (c.afterCrossCheck.length) return "missed";
  if (c.afterTests.length) return "crosscheck";
  if (c.drafted.length) return "tests";
  return "clean";
}
export const STATUS: Record<Status, { label: string; icon: string }> = {
  clean: { label: "Drafted right", icon: "M3 8.5 6.5 12 13 4.5" },
  tests: { label: "Mistake caught by finance tests", icon: "M8 2.5v7M8 12v1" },
  crosscheck: { label: "Mistake caught by the cross-check", icon: "M4 8h8M8 4v8" },
  missed: { label: "Mistake went live", icon: "M4 4l8 8M12 4l-8 8" },
};
