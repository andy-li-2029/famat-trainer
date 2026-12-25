import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { requireEditor } from "@/lib/account";
import { importUpload, previewUpload } from "@/lib/upload-actions";
import { UploadForm } from "./UploadForm";

export const metadata: Metadata = { title: "Upload questions" };

// For coaches and site admins. The file must be in the shape at the top of
// src/lib/question-file.ts.
export default function UploadPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Upload questions</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Upload />
      </Suspense>
      <TextLink href="/me">Back to Me</TextLink>
    </div>
  );
}

async function Upload() {
  const { userId, team } = await requireEditor();
  return (
    <>
      <p className="text-muted">
        Pick one test file (.json) to add to {team.name}&apos;s questions. You&apos;ll see a
        preview first, and you can add pictures there.
      </p>
      <UploadForm
        key={userId} // a fresh form for each person (see setup/page.tsx)
        // Passed in from here on purpose. The preview sends back finished questions, and that
        // only works if this page (not just the form) knows about the question components.
        previewUpload={previewUpload}
        importUpload={importUpload}
      />
    </>
  );
}
