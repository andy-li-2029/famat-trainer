"use client";

import { AuthForm, TextField } from "@/components/AuthForm";
import { FOLDER_NAME_LIMIT } from "@/lib/folder-names";
import type { Folder } from "@/lib/saved";
import { createFolder, deleteFolder, renameFolder } from "@/lib/saved-actions";

export function NewFolder() {
  return (
    <Section title="New folder">
      <AuthForm action={createFolder} button="Make folder">
        {(state) => (
          <TextField
            label="Name"
            name="new_name"
            hint="Like “Ones to review” or “Tricky concepts.” Only you can see it."
            maxLength={FOLDER_NAME_LIMIT}
            defaultValue={state.name}
            autoComplete="off"
          />
        )}
      </AuthForm>
    </Section>
  );
}

export function EditFolder({ folder }: { folder: Folder }) {
  return (
    <Section title="Rename or delete this folder">
      <AuthForm action={renameFolder.bind(null, folder.id)} button="Rename">
        {(state) => (
          <TextField
            label="Name"
            name="name"
            maxLength={FOLDER_NAME_LIMIT}
            defaultValue={state.name ?? folder.name}
            autoComplete="off"
          />
        )}
      </AuthForm>
      <AuthForm action={deleteFolder.bind(null, folder.id)} button="Delete folder">
        {() => <p className="text-muted">Deleting it keeps its questions saved.</p>}
      </AuthForm>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="rounded-lg border border-line bg-surface">
      <summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold text-accent">
        {title}
      </summary>
      <div className="flex flex-col gap-6 px-4 pb-4">{children}</div>
    </details>
  );
}
