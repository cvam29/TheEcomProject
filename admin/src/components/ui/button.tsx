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
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border font-semibold whitespace-nowrap select-none disabled:cursor-not-allowed disabled:opacity-60 aria-busy:cursor-progress aria-busy:opacity-100 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "border-transparent bg-primary text-primary-foreground hover:brightness-95",
        secondary: "border-border bg-surface text-ink hover:bg-canvas",
        danger: "border-danger/40 bg-surface text-danger hover:bg-danger-tint",
        ghost: "border-transparent text-ink hover:bg-ink/5",
      },
      size: {
        md: "h-10 px-4 text-base",
        sm: "h-8 px-3 text-sm",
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
