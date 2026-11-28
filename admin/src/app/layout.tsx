import type { Metadata } from "next";
import { brand } from "@/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: brand.appName,
  description: "Store admin",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${brand.font.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
