"use client";

import { createContext, useState, type ReactNode } from "react";
import type { Folder, SavedMap } from "@/lib/saved";

type Saved = {
  folders: Folder[];
  saved: SavedMap;
  /** Null means not saved. */
  setQuestion: (questionId: string, folderIds: string[] | null) => void;
  addFolder: (folder: Folder) => void;
};

export const SavedContext = createContext<Saved | null>(null);

/**
 * Keeps track of what's saved for every Save button inside it. That way a new folder shows up
 * under every question right away, and saving doesn't have to load the whole page again.
 */
export function SavedProvider({
  startFolders,
  startSaved,
  children,
}: {
  startFolders: Folder[];
  startSaved: SavedMap;
  children: ReactNode;
}) {
  const [folders, setFolders] = useState(startFolders);
  const [saved, setSaved] = useState(startSaved);

  return (
    <SavedContext
      value={{
        folders,
        saved,
        setQuestion: (questionId, folderIds) =>
          setSaved((before) => {
            const after = { ...before };
            if (folderIds) after[questionId] = folderIds;
            else delete after[questionId];
            return after;
          }),
        addFolder: (folder) => setFolders((before) => [...before, folder]),
      }}
    >
      {children}
    </SavedContext>
  );
}
