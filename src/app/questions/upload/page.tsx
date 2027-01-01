import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { getAllDivisions, requireEditor } from "@/lib/account";
import { importUpload, previewUpload } from "@/lib/upload-actions";
import { UploadForm } from "./UploadForm";

export const metadata: Metadata = { title: "Upload questions" };

// For coaches and site admins. The file is a spreadsheet saved as CSV (src/lib/csv-file.ts) or
// JSON (the shape at the top of src/lib/question-file.ts).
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
  const [{ userId, team }, divisions] = await Promise.all([requireEditor(), getAllDivisions()]);
  return (
    <>
      <p className="text-muted">
        Add questions to {team.name} from a spreadsheet (.csv) or a test file (.json).
        You&apos;ll see a preview first, and you can add pictures there.
      </p>
      <details className="rounded-lg border border-line bg-surface px-4">
        <summary className="min-h-11 cursor-pointer py-2.5 font-semibold">
          How to use a spreadsheet
        </summary>
        <ol className="flex list-decimal flex-col gap-2 pb-4 pl-5">
          <li>
            {/* A plain link, because this is a file and not a page. */}
            <a
              href="/question-template.csv"
              download
              className="font-semibold text-accent underline"
            >
              Download the template
            </a>{" "}
            and open it in Google Sheets or Excel.
          </li>
          <li>
            Replace the made-up questions with yours, one per row. The solution, choices C to E and
            Exact form can be empty.
          </li>
          <li>
            For a question where students type the answer, like ciphering, leave all the choices
            empty and put the answer in Answer, like <code>√3/2</code> or <code>$1/2$</code>. If the
            question asks for a certain form, put yes in Exact form.
          </li>
          <li>
            Put math between dollar signs, like <code>$x^2$</code> or{" "}
            <code>{"$\\frac{1}{2}$"}</code>. For money, type <code>\$5</code>.
          </li>
          <li>
            Save it as a CSV. In Google Sheets: File, Download, Comma Separated Values. In Excel:
            Save As, CSV UTF-8.
          </li>
        </ol>
      </details>
      <UploadForm
        key={userId} // a fresh form for each person (see setup/page.tsx)
        // Passed in from here on purpose. The preview sends back finished questions, and that
        // only works if this page (not just the form) knows about the question components.
        previewUpload={previewUpload}
        importUpload={importUpload}
        divisions={divisions.map(({ name }) => name)}
      />
    </>
  );
}
