import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold tracking-[0.005em] transition-all duration-150 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px",
  {
    variants: {
      variant: {
        default:
          "bg-secondary-dark text-white shadow-[0_4px_16px_var(--brand-glow)] hover:brightness-110 active:brightness-95",
        accent:
          "bg-accent-dark text-white shadow-[0_4px_16px_rgba(15,118,110,0.25)] hover:brightness-110",
        secondary:
          "glass glass-hover text-foreground border-glass",
        outline:
          "border bg-transparent text-foreground hover:bg-[var(--surface-subtle-hover)]",
        ghost: "text-foreground-muted hover:bg-[var(--surface-subtle-hover)] hover:text-foreground",
        destructive: "bg-danger-button text-white hover:brightness-110",
        link: "text-secondary-light underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 rounded-lg px-3 text-xs",
        lg: "h-12 rounded-xl px-6 text-base",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size, className }))} {...props} />
  )
);
Button.displayName = "Button";

export { Button, buttonVariants };
