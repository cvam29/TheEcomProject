// Brand settings: the only code a store fork edits besides src/content/store.ts. Colours live in ./brand.css.
// The store's name is not here: it comes live from the API's /store/settings.
import { Anek_Latin } from "next/font/google";

// Variable font with the width axis: headings and the wordmark are set at 75% width (font-stretch).
// A replacement font needs `variable: "--font-brand"`; without a wdth axis condensed text renders at normal width.
const font = Anek_Latin({ variable: "--font-brand", subsets: ["latin"], axes: ["wdth"] });

export const brand: {
  /** Shown in place of the store name when the API can't say which store this is. */
  appName: string;
  font: typeof font;
} = {
  appName: "Shop",
  font,
};
