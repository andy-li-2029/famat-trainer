import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FAMAT Trainer",
  description: "Practice for the FAMAT math team",
};

// The root layout wraps every page in the app.
// Fonts and theme colors come later in task 1.2 (theme tokens).
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
