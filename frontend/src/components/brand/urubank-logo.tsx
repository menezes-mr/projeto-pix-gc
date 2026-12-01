import React from "react";
import { cn } from "@/lib/utils";

interface UruBankLogoProps {
  size?: "sm" | "md" | "lg";
  variant?: "light" | "dark";
  showText?: boolean;
  className?: string;
}

const iconSizes = {
  sm: "w-8 h-8 rounded-lg",
  md: "w-10 h-10 rounded-xl",
  lg: "w-12 h-12 rounded-2xl",
};

const textSizes = {
  sm: "text-lg",
  md: "text-xl",
  lg: "text-3xl",
};

export function UruBankLogo({
  size = "md",
  variant = "light",
  showText = true,
  className,
}: UruBankLogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <div
        className={cn(
          "bg-gradient-to-br from-indigo-900 via-indigo-600 to-emerald-500 flex items-center justify-center shadow-md shadow-indigo-600/20 shrink-0",
          iconSizes[size],
        )}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 64 64"
          fill="none"
          className="w-[70%] h-[70%]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M16 14v19c0 8.837 7.163 16 16 16s16-7.163 16-16V14h-8.5v18.8c0 4.253-3.358 7.7-7.5 7.7s-7.5-3.447-7.5-7.7V14H16z"
            fill="#ffffff"
          />
          <circle cx="48" cy="14" r="4.5" fill="#34d399" />
        </svg>
      </div>
      {showText && (
        <span
          className={cn(
            "font-extrabold tracking-tight leading-none",
            textSizes[size],
            variant === "dark" ? "text-white" : "text-slate-900",
          )}
        >
          Uru
          <span
            className={
              variant === "dark" ? "text-emerald-400" : "text-indigo-600"
            }
          >
            Bank
          </span>
        </span>
      )}
    </div>
  );
}
