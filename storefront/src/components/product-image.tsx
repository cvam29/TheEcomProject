import { useId, type CSSProperties } from "react";
import Image from "next/image";

/** The two words printed on the drawn tub's label: the name's first and last word. */
export const labelLines = (name: string): [string, string] => {
  const words = name.split(/\s+/).filter(Boolean);
  return [words[0] ?? "", words.length > 1 ? words[words.length - 1] : ""];
};

/**
 * A product's picture on its tinted tile colour (`--c`): the API's photo, or, when there is none, the drawn tub
 * from the mock-up (lid with ridges, a body in the tile colour, a printed label), so a tile is never empty.
 * Without `tint` it inherits `--c` from its parent (the product page's Tint), so tile and tub change colour together.
 */
export function ProductImage({
  image,
  name,
  lines = labelLines(name),
  tint,
  className = "",
}: {
  image: string | null | undefined;
  name: string;
  lines?: [string, string];
  tint?: string;
  className?: string;
}) {
  const shade = useId();
  return (
    <span className={`pimg ${className}`} style={tint ? ({ "--c": tint } as CSSProperties) : undefined}>
      {image ? (
        <Image src={image} alt={name} width={600} height={600} sizes="(min-width: 900px) 25vw, 50vw" />
      ) : (
        <svg viewBox="0 0 120 156" role="img" aria-label={name}>
          <defs>
            <linearGradient id={shade} x1="0" x2="1">
              <stop offset="0" stopOpacity=".2" />
              <stop offset=".2" stopColor="#fff" stopOpacity=".2" />
              <stop offset=".5" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopOpacity=".24" />
            </linearGradient>
          </defs>
          <ellipse cx="60" cy="148" rx="46" ry="5" opacity=".14" />
          <rect x="20" y="4" width="80" height="24" rx="5" fill="var(--ink)" />
          <path d="M30 9v14M40 9v14M50 9v14M60 9v14M70 9v14M80 9v14M90 9v14" stroke="#fff" strokeOpacity=".16" strokeWidth="2" />
          <rect x="12" y="26" width="96" height="120" rx="12" fill="var(--c)" />
          <rect x="12" y="54" width="96" height="66" fill="#fff" />
          <rect x="20" y="62" width="80" height="5" fill="var(--ink)" />
          <text x="20" y="84" className="tub-t">
            {lines[0]}
          </text>
          <text x="20" y="100" className="tub-t">
            {lines[1]}
          </text>
          <path d="M20 108h62M20 112h62M20 116h52" stroke="var(--ink)" />
          <rect x="12" y="26" width="96" height="120" rx="12" fill={`url(#${shade})`} />
          <rect x="20" y="4" width="80" height="24" rx="5" fill={`url(#${shade})`} />
        </svg>
      )}
    </span>
  );
}
