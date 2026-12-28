"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The phone's own dropdown, which copes with long lists better than a page of boxes. */
export function Dropdown({
  label,
  name,
  value,
  onPick,
  disabled,
  required,
  children,
}: {
  label: string;
  /** Leave out if the server doesn't need the answer. */
  name?: string;
  value: string;
  onPick: (value: string) => void;
  disabled?: boolean;
  /** The form won't send while the picked option is an empty one. */
  required?: boolean;
  children: ReactNode;
}) {
  const select = useRef<HTMLSelectElement>(null);

  // React resets a form after sending it, which would put every dropdown back to its first
  // choice without telling us. Marking the current choice as the default makes a reset keep it.
  useEffect(() => {
    if (!select.current) return;
    for (const option of select.current.options) option.defaultSelected = option.value === value;
    select.current.value = value;
  });

  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="font-semibold">{label}</span>
      <select
        ref={select}
        name={name}
        value={value}
        onChange={(event) => onPick(event.target.value)}
        disabled={disabled}
        required={required}
        className="min-h-11 w-full rounded-lg border border-muted bg-surface px-3 text-base disabled:opacity-60"
      >
        {children}
      </select>
    </label>
  );
}
