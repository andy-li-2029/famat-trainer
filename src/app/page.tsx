import { ComingSoon } from "@/components/ComingSoon";
import { SetupCheck } from "@/components/SetupCheck";

export default function Home() {
  return (
    <div className="flex flex-col gap-4">
      <SetupCheck />
      <h1 className="text-2xl font-semibold">Welcome to FAMAT Trainer</h1>
      <p className="text-muted">
        Your streak, today&apos;s practice and team news will show up here.
      </p>
      <ComingSoon task="1.15" />
    </div>
  );
}
