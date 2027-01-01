import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { LookWatcher } from "@/components/LookWatcher";
import { FONT_VARIABLES } from "@/lib/fonts";
import { LOOK_STARTUP_SCRIPT } from "@/lib/look";
import "./globals.css";

export const metadata: Metadata = {
  // Each page sets its own title; this adds " · FAMAT Trainer" after it.
  title: { template: "%s · FAMAT Trainer", default: "FAMAT Trainer" },
  description: "Practice for the FAMAT math team",
  // Asks Google and other search engines not to list the site. It's only for our team.
  robots: { index: false, follow: false },
};

// "cover" lets the page reach the screen edges on phones with notches;
// the bottom tab bar adds padding for the safe area itself.
export const viewport: Viewport = { viewportFit: "cover" };

// The root layout wraps every page in the app.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the startup script changes attributes
    // on <html> before React loads, and that difference is expected.
    <html lang="en" className={`h-full antialiased ${FONT_VARIABLES}`} suppressHydrationWarning>
      <head>
        {/* Sets the theme, font and text size before anything is drawn (see src/lib/look.ts). */}
        <script dangerouslySetInnerHTML={{ __html: LOOK_STARTUP_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <LookWatcher />
        {/* The menu needs to know the page's address. For addresses with an id in them, such as
            /questions/[id], that isn't known when the app is built, so the menu fills in when
            someone opens the page. The empty bar holds its place. */}
        <Suspense fallback={<div className="h-14 border-b border-line bg-surface" />}>
          <AppNav />
        </Suspense>
        {/* Bottom padding on phones so the tab bar never covers content. */}
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-10">
          {children}
        </main>
      </body>
    </html>
  );
}
