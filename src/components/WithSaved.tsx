import type { ReactNode } from "react";
import { SavedProvider } from "@/components/SavedProvider";
import { getFolders, getSavedMap } from "@/lib/saved";

/** Goes around any Save buttons. Loads whether these questions are saved, and the folders. */
export async function WithSaved({
  questionIds,
  children,
}: {
  questionIds: string[];
  children: ReactNode;
}) {
  const [folders, saved] = await Promise.all([getFolders(), getSavedMap(questionIds)]);
  return (
    <SavedProvider
      // Start over when the page moves to other questions, or a folder was renamed or deleted.
      key={JSON.stringify([questionIds, folders])}
      startFolders={folders}
      startSaved={saved}
    >
      {children}
    </SavedProvider>
  );
}
