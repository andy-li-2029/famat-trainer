import type { Metadata } from "next";
import { ComingSoon } from "@/components/ComingSoon";
import { ThemePicker } from "@/components/ThemePicker";
import { signOut } from "@/lib/auth-actions";

export const metadata: Metadata = { title: "Me" };

export default function MePage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Me</h1>
      <ThemePicker />
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Profile</h2>
        <ComingSoon task="1.6" />
      </section>
      <form action={signOut}>
        <button
          type="submit"
          className="min-h-11 w-full rounded-lg border border-line bg-surface px-4 font-semibold sm:w-auto"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
