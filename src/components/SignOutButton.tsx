import { signOut } from "@/lib/auth-actions";

export function SignOutButton() {
  return (
    <form action={signOut}>
      <button
        type="submit"
        className="min-h-11 w-full rounded-lg border border-line bg-surface px-4 font-semibold sm:w-auto"
      >
        Sign out
      </button>
    </form>
  );
}
