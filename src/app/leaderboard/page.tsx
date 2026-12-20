import type { Metadata } from "next";
import { ComingSoon } from "@/components/ComingSoon";

export const metadata: Metadata = { title: "Leaderboard" };

export default function LeaderboardPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Leaderboard</h1>
      <p className="text-muted">See how you rank against your teammates.</p>
      <ComingSoon task="1.16" />
    </div>
  );
}
