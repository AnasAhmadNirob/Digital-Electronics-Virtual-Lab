import type { HTMLAttributes } from "react";
import { cn } from "../../utils/cn";

export type BadgeVariant = "neutral" | "accent" | "success" | "warning" | "error";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-[#1B2532] text-[#94A3B8] border-[#263342]",
  accent: "bg-[#3B82F6]/12 text-[#60A5FA] border-[#3B82F6]/35",
  success: "bg-[#22C55E]/12 text-[#4ADE80] border-[#22C55E]/35",
  warning: "bg-[#F59E0B]/12 text-[#FBBF24] border-[#F59E0B]/35",
  error: "bg-[#EF4444]/12 text-[#F87171] border-[#EF4444]/35",
};

export function Badge({ variant = "neutral", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 text-[10px] font-mono font-medium uppercase tracking-wider whitespace-nowrap leading-none",
        BADGE_CLASSES[variant],
        className,
      )}
      {...props}
    />
  );
}
