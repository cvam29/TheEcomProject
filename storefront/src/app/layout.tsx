import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { brand } from "@/brand";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { getCategories, getCollections, getSettings } from "@/lib/catalog";
import "./globals.css";

/** The header and footer's data. When the API is down the chrome still renders (with the app name), and the page shows the failure. */
async function chrome() {
  try {
    const [settings, categories, collections] = await Promise.all([getSettings(), getCategories(), getCollections()]);
    const { name, gstin, flatShipping, freeShippingOver } = settings;
    return { name, gstin, flatShipping, freeShippingOver, categories, collections };
  } catch (e) {
    unstable_rethrow(e); // Next's own signals (a request-time API during prerender) must pass through
    return { name: brand.appName, gstin: null, flatShipping: 0, freeShippingOver: 0, categories: [], collections: [] };
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await chrome();
  return { title: { default: name, template: `%s | ${name}` } };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const c = await chrome();
  return (
    <html lang="en" className={brand.font.variable}>
      <body>
        <Header name={c.name} categories={c.categories} flatShipping={c.flatShipping} freeShippingOver={c.freeShippingOver} />
        <main>{children}</main>
        <Footer name={c.name} gstin={c.gstin} categories={c.categories} collections={c.collections} />
      </body>
    </html>
  );
}
