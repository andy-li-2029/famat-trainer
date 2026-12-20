import type { Metadata } from "next";
import { ComingSoon } from "@/components/ComingSoon";

export const metadata: Metadata = { title: "Tests" };

export default function TestsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Tests</h1>
      <p className="text-muted">Timed mock tests and topic tests, scored like the real thing.</p>
      <ComingSoon task="1.13" />
    </div>
  );
}
