// Brand settings: the only code a store fork edits (see BRANDING.md). Colours live in ./brand.css.
// The store's name is not here: it comes live from the API's /store/settings.
import { Archivo } from "next/font/google";

// Variable font with the width axis: the login panel sets the store name condensed (font-stretch 75%); the shell no longer does.
// A replacement font needs `variable: "--font-brand"`; without a wdth axis condensed text just renders at normal width.
const font = Archivo({ variable: "--font-brand", subsets: ["latin"], axes: ["wdth"] });

export const brand: {
  /** Shown when the API can't say which store this is, and in the browser tab. */
  appName: string;
  font: typeof font;
  /** Optional logo, a path under /public (e.g. "/brand/logo.svg"). Replaces the initials mark in the sidebar (and shows on the login panel); omit for none. */
  logo?: string;
} = {
  appName: "Ecom Admin",
  font,
};
