import type { ReactNode } from "react";

/** The narrow, centered column every sign-in page uses. */
export function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </div>
  );
}
