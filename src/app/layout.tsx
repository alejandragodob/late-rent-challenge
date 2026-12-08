import "./globals.css";
import type { ReactNode } from "react";
import { Figtree, Fraunces } from "next/font/google";

const sans = Figtree({ subsets: ["latin", "latin-ext"], variable: "--font-figtree" });
const serif = Fraunces({ subsets: ["latin"], weight: ["600"], variable: "--font-fraunces" });

export const metadata = { title: "Rent follow-up · Rumli" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
