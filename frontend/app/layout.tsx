import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "MakeApp",
  description: "Foundational Next.js app configured with Tailwind CSS",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" className="h-full bg-slate-950 text-slate-50">
      <body className="min-h-full bg-slate-950">
        <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-16 px-6 py-24">
          {children}
        </main>
      </body>
    </html>
  );
}
