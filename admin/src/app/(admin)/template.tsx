import type { ReactNode } from "react";
import { FadeIn } from "@/components/motion/fade-in";

/** Every signed-in page fades in once per path (see FadeIn). */
export default function Template({ children }: { children: ReactNode }) {
  return <FadeIn>{children}</FadeIn>;
}
