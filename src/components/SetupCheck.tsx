import { Suspense } from "react";
import { requireMember } from "@/lib/account";

/**
 * Put this on a page to send people who haven't finished setup to the setup page. It draws
 * nothing, and the rest of the page doesn't wait for it.
 *
 * A page that calls requireMember() itself doesn't need this. It isn't what protects
 * anyone's data, either: the database's rules (RLS) do that.
 */
export function SetupCheck() {
  return (
    <Suspense fallback={null}>
      <Check />
    </Suspense>
  );
}

async function Check() {
  await requireMember();
  return null;
}
