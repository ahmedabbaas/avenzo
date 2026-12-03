import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Avenzo",
  description: "A fresh social experience.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
