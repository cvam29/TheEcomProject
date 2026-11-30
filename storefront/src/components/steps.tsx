import type { OrderStatus } from "@/lib/orders";
import { StepsFill } from "./motion/steps-fill";

const STEPS: { status: OrderStatus; name: string }[] = [
  { status: "Pending", name: "Placed" },
  { status: "Confirmed", name: "Confirmed" },
  { status: "Shipped", name: "Shipped" },
  { status: "Delivered", name: "Delivered" },
];

/** Spec §7.6 progress: Placed, Confirmed, Shipped, Delivered from `status`, without dates (the API has none). */
export function Steps({ status }: { status: OrderStatus }) {
  const at = STEPS.findIndex((s) => s.status === status);
  return (
    <StepsFill>
      {STEPS.map((s, i) => (
        <li key={s.status} className={i <= at ? "done" : undefined} aria-current={i === at ? "step" : undefined}>
          {i <= at && <i />}
          {s.name}
        </li>
      ))}
    </StepsFill>
  );
}
