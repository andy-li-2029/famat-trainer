"use client";

import { useState, useTransition } from "react";
import { FilePicker } from "@/components/FilePicker";
import { removePicture, savePicture, type PicturesResult } from "@/lib/picture-actions";
import { imagesForDisplay, MAX_PICTURES, PICTURE_TYPES, type StoredImage } from "@/lib/question-images";
import { shrinkPicture } from "@/lib/shrink-picture";

const BUTTON = "min-h-11 border border-muted bg-surface";

// A question's pictures. Each change saves right away, apart from the text form below it.
export function PictureEditor({
  questionId,
  saved,
  verified,
}: {
  questionId: string;
  saved: StoredImage[];
  verified: boolean;
}) {
  const [images, setImages] = useState(saved);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();

  function run(work: () => Promise<PicturesResult>, done: string) {
    setMessage("");
    setError("");
    startTransition(async () => {
      const result = await work().catch(() => ({
        error: "Couldn't reach the app. Check your internet and try again.",
      }));
      if ("error" in result) return setError(result.error);
      setImages(result.images);
      setMessage(verified ? `${done} Verify the question again so students can see it.` : done);
    });
  }

  function save(file: File, replaces?: string) {
    run(
      async () => {
        const blob = await shrinkPicture(file);
        if (!blob) return { error: "This browser can't open that picture. Try a PNG or JPEG." };
        const form = new FormData();
        form.set("picture", blob);
        return savePicture(questionId, form, replaces);
      },
      replaces ? "Picture replaced." : "Picture added.",
    );
  }

  function remove(path: string) {
    // The file is deleted for good, so one stray tap shouldn't be enough.
    if (!window.confirm("Remove this picture? You'd have to upload it again to get it back.")) return;
    run(() => removePicture(questionId, path), "Picture removed.");
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div>
        <h2 className="font-semibold">Pictures</h2>
        <p className="text-sm text-muted">
          They show under the question. Changes here save right away
          {verified && ", and students won't see the question until you verify it again"}.
        </p>
      </div>
      {images.length > 0 && (
        <ul className="flex flex-col gap-4">
          {imagesForDisplay(images).map(({ src, alt }, i) => {
            const { path } = images[i];
            return (
              <li key={path} className="flex flex-col gap-2">
                {/* A plain <img>, for the reason in QuestionView.tsx. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={alt ?? `Picture ${i + 1}`}
                  className="h-auto max-h-60 w-auto max-w-full self-start rounded-lg border border-line bg-figure p-2"
                />
                <div className="flex gap-2">
                  <FilePicker
                    label="Replace"
                    accept={PICTURE_TYPES}
                    disabled={busy}
                    onPick={([file]) => save(file, path)}
                    className={`flex-1 ${BUTTON}`}
                  />
                  <button
                    type="button"
                    onClick={() => remove(path)}
                    disabled={busy}
                    className="min-h-11 flex-1 rounded-lg border border-wrong bg-surface px-4 font-semibold text-wrong disabled:opacity-60"
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {images.length < MAX_PICTURES && (
        <FilePicker
          label="Add a picture"
          accept={PICTURE_TYPES}
          disabled={busy}
          onPick={([file]) => save(file)}
          className={BUTTON}
        />
      )}
      {/* role="status" makes screen readers say each update as it appears. */}
      <div role="status" className="empty:hidden">
        {busy && <p className="text-muted">Saving…</p>}
        {!busy && message && <p className="text-correct">{message}</p>}
        {!busy && error && <p className="text-wrong">{error}</p>}
      </div>
    </section>
  );
}
