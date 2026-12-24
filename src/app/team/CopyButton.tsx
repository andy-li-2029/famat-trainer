"use client";

import { useState } from "react";

export function CopyButton({ text }: { text: string }) {
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied");
    } catch {
      // Some school computers block this.
      setMessage("Couldn't copy. Select the code instead.");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={copy}
        className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent"
      >
        Copy
      </button>
      <span role="status" className="text-muted">
        {message}
      </span>
    </>
  );
}
