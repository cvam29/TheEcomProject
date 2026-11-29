import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * primary: the one main action on a screen (brand accent). secondary: everything else, incl. Cancel.
 * danger: destructive actions (text and border; a filled style belongs only inside a confirmation dialog,
 * add it with the first one). ghost: text-only, low emphasis.
 * For a link that looks like a button: <Link className={buttonVariants({ variant: "secondary" })}>.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border font-medium whitespace-nowrap shadow-lift transition-[background-color,transform] duration-150 ease-[cubic-bezier(.2,.7,.2,1)] select-none active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100 aria-busy:cursor-progress aria-busy:opacity-100 motion-reduce:transition-none motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "border-[color-mix(in_srgb,var(--brand-accent-ink)_22%,var(--brand-accent))] bg-primary text-primary-foreground hover:bg-[color-mix(in_srgb,var(--brand-accent-ink)_7%,var(--brand-accent))]",
        secondary: "border-line-strong bg-surface text-ink hover:bg-canvas",
        danger: "border-line-strong bg-surface text-danger hover:bg-danger-tint",
        ghost: "border-transparent text-ink shadow-none hover:bg-hover",
      },
      size: {
        md: "h-9 px-3.5 text-sm",
        sm: "h-[30px] px-2.5 text-[13px]",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

type Props = ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    /** While true the button is disabled, marked aria-busy and shows `pendingLabel` (e.g. "Saving…"). */
    pending?: boolean;
    pendingLabel?: string;
  };

function Button({ className, variant, size, pending, pendingLabel, disabled, children, ...props }: Props) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending && pendingLabel ? pendingLabel : children}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
