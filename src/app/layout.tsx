import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Studio NPV app",
  description: "Built by Studio NPV",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-neutral-900 antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:p-2">Skip to content</a>
        <main id="main" className="mx-auto max-w-2xl px-4 py-10">{children}</main>
        <footer className="mx-auto max-w-2xl px-4 py-6 text-sm text-neutral-700">
          <nav aria-label="Legal" className="flex flex-wrap gap-4">
            <a href="/privacy/" className="underline">Privacy notice</a>
            <a href="/terms/" className="underline">Terms</a>
            <a href="/account/" className="underline">Your data rights</a>
          </nav>
        </footer>
      </body>
    </html>
  );
}
