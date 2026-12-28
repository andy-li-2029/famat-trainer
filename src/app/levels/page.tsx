import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { PointsRules } from "@/components/PointsRules";
import { requireMember } from "@/lib/account";
import { getMyProgress } from "@/lib/progress";
import { LevelList } from "./LevelList";

export const metadata: Metadata = { title: "Levels" };

// All ten levels with the points each one takes, and where you are. Home and the leaderboard only
// have room for one level at a time.
export default function LevelsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Levels</h1>
        <p className="text-muted">
          Your level comes from every point you&apos;ve ever earned, so it never goes down or
          starts over.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <MyLevels />
      </Suspense>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">How to earn points</h2>
        <PointsRules />
        <p className="text-sm text-muted">
          A ciphering question pays more the faster you get it, also once each season.
        </p>
      </section>
      <div className="flex flex-wrap gap-x-6">
        <TextLink href="/">Back to Home</TextLink>
        <TextLink href="/leaderboard">Leaderboard</TextLink>
      </div>
    </div>
  );
}

async function MyLevels() {
  const { team } = await requireMember();
  const { points_total } = await getMyProgress(team.id);
  return <LevelList points={points_total} />;
}
