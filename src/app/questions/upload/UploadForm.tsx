"use client";

import { useState, useTransition } from "react";
import { FilePicker } from "@/components/FilePicker";
import type { TestDetails } from "@/lib/csv-file";
import { MAX_FILE_BYTES } from "@/lib/question-file";
import { uploadPicture } from "@/lib/picture-actions";
import { PICTURE_TYPES } from "@/lib/question-images";
import { shrinkPicture } from "@/lib/shrink-picture";
import type { ImportResult, Pictures, Preview } from "@/lib/upload-actions";
import { DetailsForm } from "./DetailsForm";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const LOST_CONNECTION = { error: "Couldn't reach the app. Check your internet and try again." };

/** "3.png" goes with question 3. */
const numberIn = (fileName: string) => {
  const number = /^#?0*(\d{1,3})\.\w+$/.exec(fileName)?.[1];
  return number === undefined ? null : Number(number);
};

type Upload<Result> = (
  contents: string,
  pictures: Pictures,
  details: TestDetails | null,
) => Promise<Result>;

/** A picture waiting on this device. It's only sent when you import. */
type Picture = {
  blob: Blob;
  /** Shows the picture in this browser before it's sent anywhere. */
  url: string;
  /** Where it was stored, once it's been sent. */
  path?: string;
};

const NO_DETAILS: TestDetails = { name: "", division: "", year: "", level: "" };

// Pick a file (a spreadsheet also asks about the test) -> the server checks it and sends back a
// preview -> add pictures -> import.
export function UploadForm({
  previewUpload,
  importUpload,
  divisions,
}: {
  previewUpload: Upload<Preview>;
  importUpload: Upload<ImportResult>;
  /** Their names. */
  divisions: string[];
}) {
  const [contents, setContents] = useState("");
  /** Only for a spreadsheet. Null means the file is JSON, which describes its own test. */
  const [details, setDetails] = useState<TestDetails | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  /** By question number. */
  const [pictures, setPictures] = useState<Record<number, Picture>>({});
  /** What went wrong with the pictures picked last. */
  const [pictureProblems, setPictureProblems] = useState<string[]>([]);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, startTransition] = useTransition();

  const check = (
    text: string,
    chosen: Record<number, Picture>,
    about: TestDetails | null,
  ) =>
    previewUpload(
      text,
      Object.fromEntries(Object.entries(chosen).map(([n, { url }]) => [n, url])),
      about,
    ).catch(() => LOST_CONNECTION);

  function pickFile([file]: File[]) {
    setPreview(null);
    setResult(null);
    setPictureProblems([]);
    // Another test's #3 is a different question, so the pictures start over too.
    for (const { url } of Object.values(pictures)) URL.revokeObjectURL(url);
    setPictures({});
    setDetails(null);
    if (file.size > MAX_FILE_BYTES) {
      setPreview({ error: "This file is too big. Use one file per test." });
      return;
    }
    startTransition(async () => {
      const text = await file.text();
      setContents(text);
      // A spreadsheet needs its details first, and then the Preview button checks it.
      if (/\.json$/i.test(file.name)) setPreview(await check(text, {}, null));
      else setDetails(NO_DETAILS);
    });
  }

  function changeDetails(next: TestDetails) {
    setDetails(next);
    // The preview was for the old details, so it has to be checked again.
    setPreview(null);
    setResult(null);
  }

  function previewSpreadsheet() {
    startTransition(async () => {
      setPreview(await check(contents, pictures, details));
    });
  }

  function pickPictures(files: File[]) {
    setResult(null);
    startTransition(async () => {
      const problems: string[] = [];
      const next = { ...pictures };
      const picked = new Set<number>();
      for (const file of files) {
        const n = numberIn(file.name);
        if (n === null) {
          problems.push(`${file.name}: name it after its question, like 3.png.`);
          continue;
        }
        if (picked.has(n)) {
          problems.push(`${file.name}: you picked two pictures for #${n}, so only the first counts.`);
          continue;
        }
        // One at a time, because big photos can fill up a phone's memory.
        const blob = await shrinkPicture(file);
        if (!blob) {
          problems.push(`${file.name}: this browser can't open it. Try a PNG or JPEG.`);
          continue;
        }
        picked.add(n);
        next[n] = { blob, url: URL.createObjectURL(blob) };
      }
      const checked = await check(contents, next, details);
      setPictureProblems(problems);
      // If the check didn't work, keep what's on screen so nothing has to be picked again.
      if ("error" in checked) {
        setPictureProblems([...problems, checked.error]);
        return;
      }
      setPictures(next);
      setPreview(checked);
    });
  }

  function importFile() {
    if (!preview || "error" in preview) return;
    // A picture without a question that can load has nowhere to go.
    const toSend = Object.keys(pictures)
      .map(Number)
      .filter((n) => !preview.unusedPictures.includes(n));
    setResult(null);
    startTransition(async () => {
      const paths: Pictures = {};
      const sent = { ...pictures };
      for (const [i, n] of toSend.entries()) {
        let path = sent[n].path; // already sent, if this is another try
        if (!path) {
          setProgress(`Saving picture ${i + 1} of ${toSend.length}…`);
          const form = new FormData();
          form.set("picture", sent[n].blob);
          const saved = await uploadPicture(form).catch(() => LOST_CONNECTION);
          if ("error" in saved) {
            setPictures(sent);
            setProgress("");
            setResult({ error: `The picture for #${n} didn't save. ${saved.error}` });
            return;
          }
          path = saved.path;
          sent[n] = { ...sent[n], path };
        }
        paths[n] = path;
      }
      setProgress("Saving the questions…");
      const done = await importUpload(contents, paths, details).catch(() => LOST_CONNECTION);
      // Each stored picture belongs to one question, so forget the paths once they're used.
      setPictures(
        "error" in done
          ? sent
          : Object.fromEntries(
              Object.entries(sent).map(([n, { blob, url }]) => [n, { blob, url }]),
            ),
      );
      setProgress("");
      setResult(done);
    });
  }

  const imported = result && !("error" in result) ? result : null;
  const pictureCount =
    preview && !("error" in preview)
      ? Object.keys(pictures).length - preview.unusedPictures.length
      : 0;

  return (
    <div className="flex flex-col gap-6">
      <FilePicker
        label={preview || details ? "Choose another file" : "Choose a file"}
        accept=".csv,text/csv,.json,application/json"
        disabled={busy}
        onPick={pickFile}
        className="min-h-14 border-2 border-dashed border-muted bg-surface"
      />

      {details && !imported && (
        <DetailsForm
          details={details}
          divisions={divisions}
          onChange={changeDetails}
          onSubmit={previewSpreadsheet}
          showButton={!preview || "error" in preview}
          busy={busy}
        />
      )}

      {/* role="status" makes screen readers say each update as it appears. */}
      <div role="status" className="flex flex-col gap-4 empty:hidden">
        {busy && !preview && <p className="text-muted">Checking the file…</p>}
        {progress && <p className="text-muted">{progress}</p>}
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
            {preview.alreadyThere > 0 && !imported && (
              <p className="rounded-lg border border-line p-3 text-sm">
                {plural(preview.alreadyThere, "question")} with the same name and number{" "}
                {preview.alreadyThere === 1 ? "is" : "are"} already in the bank. Importing replaces
                any that nobody has verified. If these are new questions, change the name.
              </p>
            )}
            {preview.skipped.length > 0 && (
              <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
                {preview.skipped.map(({ label, reason }, i) => (
                  <li key={i}>
                    <span className="font-semibold">{label}:</span> {reason}
                  </li>
                ))}
              </ul>
            )}
            {!imported && (
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <p className="text-sm text-muted">
                  Name each picture after its question: 3.png goes with #3. You can pick many at
                  once.
                </p>
                <FilePicker
                  label={pictureCount > 0 ? "Add more pictures" : "Add pictures"}
                  accept={PICTURE_TYPES}
                  multiple
                  disabled={busy}
                  onPick={pickPictures}
                  className="min-h-11 border border-muted bg-surface"
                />
                {pictureCount > 0 && (
                  <p className="text-sm">{plural(pictureCount, "picture")} matched to a question.</p>
                )}
                {(pictureProblems.length > 0 || preview.unusedPictures.length > 0) && (
                  <ul role="alert" className="flex list-disc flex-col gap-1 pl-5 text-sm text-wrong">
                    {preview.unusedPictures.map((n) => (
                      <li key={n}>The picture for #{n} won&apos;t be used: that question isn&apos;t loading.</li>
                    ))}
                    {pictureProblems.map((problem) => (
                      <li key={problem} className="break-words">
                        {problem}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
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
