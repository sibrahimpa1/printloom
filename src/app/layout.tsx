import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Printloom", template: "%s · Printloom" },
  description: "Make planners, workbooks, invitations and working spreadsheets, check them for print and personalise them for every customer.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
