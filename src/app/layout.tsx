import "./globals.css";
import type { ReactNode } from "react";
import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";

// Rumli's typefaces: Plus Jakarta Sans for everything, a serif (Nantes on rumli.com) for accents.
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], variable: "--font-jakarta" });
const newsreader = Newsreader({ subsets: ["latin", "latin-ext"], weight: ["400", "600"], variable: "--font-newsreader" });

export const metadata = { title: "Rent · Rumli" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${jakarta.variable} ${newsreader.variable}`}>
      <body>{children}</body>
    </html>
  );
}
