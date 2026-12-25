import { Suspense } from "react";
import { requireMember } from "@/lib/account";
import { getMyProgress } from "@/lib/progress";
import { ProgressCards } from "./ProgressCards";

// Home: your streak and points, and a nudge to practice today.
export default function Home() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Welcome to FAMAT Trainer</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Progress />
      </Suspense>
    </div>
  );
}

async function Progress() {
  // Also sends anyone who hasn't finished setup to the setup page.
  const { team } = await requireMember();
  return <ProgressCards progress={await getMyProgress(team.id)} />;
}
