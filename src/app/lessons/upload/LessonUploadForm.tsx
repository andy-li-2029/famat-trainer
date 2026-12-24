"use client";

import { useState, useTransition } from "react";
import { TextLink } from "@/components/AuthForm";
import {
  importLessons,
  previewLessons,
  type LessonImport,
  type LessonPreview,
} from "@/lib/lesson-actions";
import { MAX_LESSON_FILE_BYTES } from "@/lib/lesson-file";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const LOST_CONNECTION = { error: "Couldn't reach the app. Check your internet and try again." };

// Pick a file -> the server checks it and says what it would do -> import.
export function LessonUploadForm() {
  const [contents, setContents] = useState("");
  const [preview, setPreview] = useState<LessonPreview | null>(null);
  const [result, setResult] = useState<LessonImport | null>(null);
  const [busy, startTransition] = useTransition();

  function pickFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setPreview(null);
    setResult(null);
    if (file.size > MAX_LESSON_FILE_BYTES) {
      setPreview({ error: "This file is too big. Split it into smaller ones." });
      input.value = "";
      return;
    }
    startTransition(async () => {
      const text = await file.text();
      const checked = await previewLessons(text).catch(() => LOST_CONNECTION);
      setContents(text);
      setPreview(checked);
      input.value = ""; // lets you pick the same file again after fixing it
    });
  }

  const ready = preview && !("error" in preview) ? preview : null;
  const imported = result && !("error" in result) ? result : null;
  const error =
    (preview && "error" in preview && preview.error) || (result && "error" in result && result.error);

  return (
    <div className="flex flex-col gap-6">
      <label
        className={`flex min-h-14 items-center justify-center rounded-lg border-2 border-dashed border-muted bg-surface px-4 font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
          busy ? "opacity-60" : "cursor-pointer"
        }`}
      >
        {preview ? "Choose another file" : "Choose a file"}
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(event) => pickFile(event.currentTarget)}
          className="sr-only"
        />
      </label>

      {/* role="status" makes screen readers say each update as it appears. */}
      <div role="status" className="flex flex-col gap-4 empty:hidden">
        {busy && !preview && <p className="text-muted">Checking the file…</p>}
        {error && <p className="rounded-lg border border-wrong bg-surface p-3 text-wrong">{error}</p>}
        {imported && (
          <div className="rounded-lg border border-correct bg-surface p-3">
            <p className="font-semibold">Done.</p>
            <p>
              Saved {plural(imported.lessons, "lesson")} and steps for{" "}
              {plural(imported.steps, "question")}.
              {imported.kept > 0 && ` ${imported.kept} already checked, so left as is.`}
            </p>
            <p className="text-muted">Students won&apos;t see them until someone checks them.</p>
            <TextLink href="/lessons">Check them now</TextLink>
          </div>
        )}
      </div>

      {ready && (
        <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
          <div>
            <h2 className="text-lg font-semibold">In this file</h2>
            <p className="text-muted">
              {plural(ready.titles.length, "lesson")} · steps for{" "}
              {plural(ready.stepsCount, "question")}
              {ready.kept > 0 && ` · ${ready.kept} already checked, so they won't change`}
              {ready.skipped.length > 0 && ` · ${ready.skipped.length} skipped`}
            </p>
          </div>
          {ready.skipped.length > 0 && (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
              {ready.skipped.map(({ label, reason }, i) => (
                <li key={i}>
                  <span className="font-semibold">{label}:</span> {reason}
                </li>
              ))}
            </ul>
          )}
          {!imported && ready.titles.length + ready.stepsCount > 0 && (
            <button
              type="button"
              onClick={() =>
                startTransition(async () => {
                  setResult(await importLessons(contents).catch(() => LOST_CONNECTION));
                })
              }
              disabled={busy}
              className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
            >
              {busy ? "One moment…" : "Import"}
            </button>
          )}
          {ready.titles.length > 0 && (
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {ready.titles.map((title, i) => (
                <li key={i}>{title}</li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
