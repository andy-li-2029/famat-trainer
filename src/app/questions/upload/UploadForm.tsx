"use client";

import { useState, useTransition } from "react";
import { MAX_FILE_BYTES } from "@/lib/question-file";
import type { ImportResult, Preview } from "@/lib/upload-actions";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const LOST_CONNECTION = { error: "Couldn't reach the app. Check your internet and try again." };

// Pick a file -> the server checks it and sends back a preview -> import.
export function UploadForm({
  previewUpload,
  importUpload,
}: {
  previewUpload: (contents: string) => Promise<Preview>;
  importUpload: (contents: string) => Promise<ImportResult>;
}) {
  const [contents, setContents] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, startTransition] = useTransition();

  function pickFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setPreview(null);
    setResult(null);
    if (file.size > MAX_FILE_BYTES) {
      setPreview({ error: "This file is too big. Use one file per test." });
      input.value = "";
      return;
    }
    startTransition(async () => {
      const text = await file.text();
      const checked = await previewUpload(text).catch(() => LOST_CONNECTION);
      setContents(text);
      setPreview(checked);
      // Lets you pick the same file again after fixing it.
      input.value = "";
    });
  }

  function importFile() {
    startTransition(async () => {
      setResult(await importUpload(contents).catch(() => LOST_CONNECTION));
    });
  }

  const imported = result && !("error" in result) ? result : null;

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
        {preview && "error" in preview && <ErrorBox message={preview.error} />}
        {result && "error" in result && <ErrorBox message={result.error} />}
        {imported && <Imported result={imported} />}
      </div>

      {preview && !("error" in preview) && (
        <>
          <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
            <div>
              <h2 className="text-lg font-semibold">{preview.testName}</h2>
              <p className="text-muted">
                {preview.division} · {plural(preview.readyCount, "question")} ready
                {preview.skipped.length > 0 && ` · ${preview.skipped.length} skipped`}
              </p>
            </div>
            {preview.skipped.length > 0 && (
              <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
                {preview.skipped.map(({ label, reason }, i) => (
                  <li key={i}>
                    <span className="font-semibold">{label}:</span> {reason}
                  </li>
                ))}
              </ul>
            )}
            {!imported && preview.readyCount > 0 && (
              <button
                type="button"
                onClick={importFile}
                disabled={busy}
                className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
              >
                {busy ? "One moment…" : `Import ${plural(preview.readyCount, "question")}`}
              </button>
            )}
          </section>
          <div className="flex flex-col gap-10">{preview.questions}</div>
        </>
      )}
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return <p className="rounded-lg border border-wrong bg-surface p-3 text-wrong">{message}</p>;
}

function Imported({ result }: { result: Exclude<ImportResult, { error: string }> }) {
  return (
    <div className="rounded-lg border border-correct bg-surface p-3">
      <p className="font-semibold">Done.</p>
      <p>
        {result.added} added, {result.updated} updated.
        {result.alreadyVerified > 0 &&
          ` ${plural(result.alreadyVerified, "verified question")} left as is.`}
      </p>
      {result.added + result.updated > 0 && (
        <p className="text-muted">
          Students won&apos;t see the new or updated ones until someone verifies them.
        </p>
      )}
    </div>
  );
}
