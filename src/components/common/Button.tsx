import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "../../utils/cn";

export type ButtonVariant = "default" | "primary" | "ghost" | "danger" | "outline";
export type ButtonSize = "xs" | "sm" | "icon" | "icon-sm";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default:
    "bg-[#151D27] text-[#E5E7EB] border border-[#263342] enabled:hover:bg-[#1B2532] enabled:hover:border-[#35475C]",
  primary:
    "bg-[#3B82F6] text-white border border-[#3B82F6] enabled:hover:bg-[#2563EB] enabled:hover:border-[#2563EB]",
  outline:
    "bg-transparent text-[#E5E7EB] border border-[#263342] enabled:hover:bg-[#151D27] enabled:hover:border-[#35475C]",
  ghost:
    "bg-transparent text-[#94A3B8] border border-transparent enabled:hover:bg-[#151D27] enabled:hover:text-[#E5E7EB]",
  danger:
    "bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/40 enabled:hover:bg-[#EF4444]/25",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "h-6 px-2 text-[11px] gap-1",
  sm: "h-7 px-2.5 text-xs gap-1.5",
  icon: "h-7 w-7 p-0",
  "icon-sm": "h-6 w-6 p-0",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "sm", active = false, type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center rounded-[4px] font-medium whitespace-nowrap transition-colors duration-150 disabled:opacity-40 select-none shrink-0",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          active &&
            "bg-[#3B82F6]/15 text-[#3B82F6] border-[#3B82F6]/45 enabled:hover:bg-[#3B82F6]/20 enabled:hover:text-[#3B82F6]",
          className,
        )}
        {...props}
      />
    );
  },
);

Button.displayName = "Button";
