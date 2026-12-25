import { Notice } from "@/components/Notice";

export function LockedNotice({ testId }: { testId: string }) {
  return (
    <Notice
      text="Practice is locked while you have a test going, because it shows answers."
      href={`/tests/${testId}`}
      link="Go back to your test"
    />
  );
}
