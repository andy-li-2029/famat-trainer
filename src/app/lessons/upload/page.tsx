import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { requireEditor } from "@/lib/account";
import { LessonUploadForm } from "./LessonUploadForm";

export const metadata: Metadata = { title: "Upload lessons" };

// For coaches and site admins. The file must be in the shape at the top of
// src/lib/lesson-file.ts.
export default function LessonUploadPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Upload lessons</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Upload />
      </Suspense>
      <TextLink href="/lessons">Back to Lessons</TextLink>
    </div>
  );
}

async function Upload() {
  const { userId, team } = await requireEditor();
  return (
    <>
      <p className="text-muted">
        Pick a lesson file (.json) for {team.name}. Upload the questions it explains first.
      </p>
      {/* The key gives each person a fresh form (see setup/page.tsx). */}
      <LessonUploadForm key={userId} />
    </>
  );
}
