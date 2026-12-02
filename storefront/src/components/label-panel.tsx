import { markFor } from "@/content/store";
import { Mark } from "./mark";

/**
 * The back-of-pack label (spec §7.2): a product's public attributes as a printed facts panel. It renders whatever
 * attributes it is given, so it follows the store's product type; a value with a food mark gets the mark beside it.
 */
export function LabelPanel({ attributes, foot }: { attributes: { key: string; label: string; value: unknown }[]; foot?: string }) {
  return (
    <div className="facts">
      <div className="facts-head">
        <h3>Label facts</h3>
        <span className="mono muted" aria-hidden="true">
          SPEC
        </span>
      </div>
      <div className="bar" />
      <dl>
        {attributes.map((a) => {
          const value = String(a.value ?? "");
          const mark = markFor(a.key, a.value);
          return (
            <div key={a.key}>
              <dt>{a.label}</dt>
              <dd>{mark ? <Mark kind={mark}>{value}</Mark> : value}</dd>
            </div>
          );
        })}
      </dl>
      {foot && <p className="foot">{foot}</p>}
    </div>
  );
}
