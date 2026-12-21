import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage } from "@/components/AuthPage";
import { TextLink } from "@/components/AuthForm";
import { ConfirmForm } from "./ConfirmForm";

export const metadata: Metadata = { title: "Almost done" };

// Links in our emails open this page. It asks for one more tap instead of finishing by
// itself, because some school email systems open every link to check it for viruses, and
// each link only works once.
export default function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  return (
    <AuthPage title="Almost done">
      {/* The link's details are only known once someone opens it, so this part loads last. */}
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Confirm searchParams={searchParams} />
      </Suspense>
      <TextLink href="/sign-in">Go to sign in</TextLink>
    </AuthPage>
  );
}

async function Confirm({ searchParams }: Pick<PageProps<"/auth/confirm">, "searchParams">) {
  const { token_hash: tokenHash, type } = await searchParams;
  if (typeof tokenHash !== "string" || (type !== "email" && type !== "recovery")) {
    return <p>This link isn&apos;t complete. Try opening it from the email again.</p>;
  }
  return <ConfirmForm tokenHash={tokenHash} type={type} />;
}
