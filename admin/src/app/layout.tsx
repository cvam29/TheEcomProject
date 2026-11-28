import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

// Variable Archivo incl. the width axis (the login page's condensed store name uses it).
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: "Ecom Admin",
  description: "Store admin",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
