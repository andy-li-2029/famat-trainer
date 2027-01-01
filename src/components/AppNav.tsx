"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavIcon, type NavIconName } from "@/components/NavIcon";
import { hasNoMenu } from "@/lib/auth-paths";

// The main navigation. Phones get a tab bar fixed to the bottom of the
// screen (easy to reach with a thumb). iPads and bigger get the links in the
// top header instead. Both use this one list, so they never disagree.
const NAV_ITEMS: { href: string; label: string; icon: NavIconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/practice", label: "Practice", icon: "practice" },
  { href: "/tests", label: "Tests", icon: "tests" },
  { href: "/learn", label: "Learn", icon: "learn" },
  { href: "/leaderboard", label: "Leaderboard", icon: "leaderboard" },
  { href: "/me", label: "Me", icon: "me" },
];

/** True if this nav item is the page we're on (or a page inside it). */
function isActive(href: string, pathname: string) {
  if (href === "/") return pathname === "/";
  // Your topics open from Learn, so that tab stays lit there.
  if (href === "/learn" && pathname.startsWith("/topics")) return true;
  return pathname.startsWith(href);
}

export function AppNav() {
  const pathname = usePathname();

  // Signing in, setting up and so on: just the app name, since the links wouldn't work.
  if (hasNoMenu(pathname)) {
    return (
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-3xl items-center px-4 text-lg font-semibold">
          FAMAT Trainer
        </div>
      </header>
    );
  }

  return (
    <>
      {/* Top header: app name on every screen, links only on md (768px) and up */}
      <header className="sticky top-0 z-10 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <Link href="/" className="text-lg font-semibold">
            FAMAT Trainer
          </Link>
          <nav aria-label="Main" className="hidden gap-1 md:flex">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.href, pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-11 items-center rounded-lg px-3 ${
                    active
                      ? "bg-accent font-semibold text-on-accent"
                      : "text-muted"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Bottom tab bar: phones only. The extra bottom padding keeps it
          clear of the iPhone home bar (the "safe area"). The labels don't grow with the
          text size setting, because six of them have to fit side by
          side. Each one is as wide as its word needs, since "Leaderboard" is so long. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="grid grid-cols-[repeat(6,auto)]">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href, pathname);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[12px] ${
                    active ? "font-semibold text-accent" : "text-muted"
                  }`}
                >
                  <NavIcon name={item.icon} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
