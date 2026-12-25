import Link from "next/link";

/** A box with a message and one big link, like "You have a test going". */
export function Notice({ text, href, link }: { text: string; href: string; link: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <p>{text}</p>
      <Link
        href={href}
        // Loading a test or practice set early would be wasted work, and could show old answers.
        prefetch={false}
        className="flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
      >
        {link}
      </Link>
    </div>
  );
}
