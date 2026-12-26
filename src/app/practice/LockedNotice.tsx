import { Notice } from "@/components/Notice";

export function LockedNotice({ testId, what = "Practice is" }: { testId: string; what?: string }) {
  return (
    <Notice
      text={`${what} locked while you have a test going, to keep answers hidden.`}
      href={`/tests/${testId}`}
      link="Go back to your test"
    />
  );
}
