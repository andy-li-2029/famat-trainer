/** A button that opens the device's file picker. The real file input is hidden inside it. */
export function FilePicker({
  label,
  accept,
  multiple,
  disabled,
  onPick,
  className,
}: {
  label: string;
  accept: string;
  multiple?: boolean;
  disabled: boolean;
  onPick: (files: File[]) => void;
  className: string;
}) {
  return (
    <label
      className={`flex items-center justify-center rounded-lg px-4 font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
        disabled ? "opacity-60" : "cursor-pointer"
      } ${className}`}
    >
      {label}
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          // Lets you pick the same file again after fixing it.
          event.currentTarget.value = "";
          if (files.length > 0) onPick(files);
        }}
        className="sr-only"
      />
    </label>
  );
}
