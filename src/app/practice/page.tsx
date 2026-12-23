import type { Metadata } from "next";
import { ComingSoon } from "@/components/ComingSoon";
import { SetupCheck } from "@/components/SetupCheck";

export const metadata: Metadata = { title: "Practice" };

export default function PracticePage() {
  return (
    <div className="flex flex-col gap-4">
      <SetupCheck />
      <h1 className="text-2xl font-semibold">Practice</h1>
      <p className="text-muted">Answer questions at your own pace, filtered by division, topic and difficulty.</p>
      <ComingSoon task="1.12" />
    </div>
  );
}
