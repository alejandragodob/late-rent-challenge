import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Rent follow-up · Rumli" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
