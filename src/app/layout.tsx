import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Algeria Open World — The Living Algeria",
  description: "Browser open-world driving and exploration game built on real Algerian map and elevation data.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#0f5d46" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#06130f] text-slate-100 antialiased">{children}</body>
    </html>
  );
}
