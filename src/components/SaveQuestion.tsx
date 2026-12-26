"use client";

import { useContext, useState, useTransition } from "react";
import { SavedContext } from "@/components/SavedProvider";
import { FOLDER_NAME_LIMIT } from "@/lib/folder-names";
import { addFolderFor, setInFolder, setSaved, type SavedResult } from "@/lib/saved-actions";

/** The Save button on a question they've answered, and its folders once it's saved. Needs
 *  <WithSaved> around it. */
export function SaveQuestion({ questionId }: { questionId: string }) {
  const context = useContext(SavedContext);
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  if (!context) return null;

  const { folders, saved, setQuestion, addFolder } = context;
  const mine = saved[questionId] ?? null;

  /** Shows the change right away, and undoes it if the server couldn't do it. */
  function change(after: string[] | null, action: () => Promise<SavedResult>) {
    setError("");
    setQuestion(questionId, after);
    startTransition(async () => {
      const result = await action().catch(() => OFFLINE);
      if (result.error) {
        setQuestion(questionId, mine);
        setError(result.error);
      }
    });
  }

  function add() {
    setError("");
    startTransition(async () => {
      const result: Awaited<ReturnType<typeof addFolderFor>> = await addFolderFor(
        questionId,
        name,
      ).catch(() => OFFLINE);
      if (result.folder) {
        addFolder(result.folder);
        setName("");
        if (!result.error) setQuestion(questionId, [...(mine ?? []), result.folder.id]);
      }
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-pressed={mine !== null}
        disabled={busy}
        onClick={() => change(mine ? null : [], () => setSaved(questionId, !mine))}
        className="min-h-11 w-fit rounded-lg border border-muted bg-surface px-4 font-semibold"
      >
        {mine ? "★ Saved" : "☆ Save"}
      </button>

      {mine && (
        <details className="rounded-lg border border-line bg-surface">
          <summary className="min-h-11 cursor-pointer px-4 py-2.5 break-words">
            Folders:{" "}
            {folders
              .filter((folder) => mine.includes(folder.id))
              .map((folder) => folder.name)
              .join(", ") || "none"}
          </summary>
          <div className="flex flex-col gap-2 px-4 pb-4">
            {folders.map((folder) => {
              const inside = mine.includes(folder.id);
              return (
                <label key={folder.id} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={inside}
                    disabled={busy}
                    onChange={() =>
                      change(
                        inside ? mine.filter((id) => id !== folder.id) : [...mine, folder.id],
                        () => setInFolder(questionId, folder.id, !inside),
                      )
                    }
                    className="size-5 shrink-0 accent-accent"
                  />
                  <span className="min-w-0 break-words">{folder.name}</span>
                </label>
              );
            })}
            <form
              action={add}
              className="flex flex-wrap items-end gap-2"
            >
              <label className="flex min-w-40 flex-1 flex-col gap-1">
                <span className="font-semibold">New folder</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={FOLDER_NAME_LIMIT}
                  required
                  autoComplete="off"
                  className="min-h-11 w-full rounded-lg border border-muted bg-surface px-3 text-base"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-lg border border-accent px-4 font-semibold text-accent disabled:opacity-60"
              >
                Add
              </button>
            </form>
          </div>
        </details>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
          {error}
        </p>
      )}
    </div>
  );
}

const OFFLINE = { error: "Couldn't reach the app. Check your internet and try again." };
