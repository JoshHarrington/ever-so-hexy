import Link from "next/link";
import type { MouseEventHandler, ReactNode } from "react";

function joinClasses(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

interface BadgeProps {
  href?: string;
  onClick?: MouseEventHandler<HTMLElement>;
  className?: string;
  testId?: string;
  ariaLabel?: string;
  type?: "button" | "submit";
  children: ReactNode;
}

export function Badge({
  href,
  onClick,
  className,
  testId,
  ariaLabel,
  type = "button",
  children,
}: BadgeProps) {
  const classes = joinClasses(
    "inline-flex items-center justify-center rounded-full bg-white p-3.5 text-teal-600 shadow",
    "pointer-events-auto cursor-pointer border-0 transition",
    "hover:ring hover:ring-teal-500/25 focus-visible:outline-none focus-visible:ring focus-visible:ring-teal-500/50",
    className,
  );

  if (href) {
    return (
      <Link
        href={href}
        data-testid={testId}
        aria-label={ariaLabel}
        onClick={onClick}
        className={classes}
      >
        {children}
      </Link>
    );
  }

  return (
    <button
      type={type}
      data-testid={testId}
      aria-label={ariaLabel}
      onClick={onClick}
      className={classes}
    >
      {children}
    </button>
  );
}

interface TextBadgeProps {
  href?: string;
  onClick?: MouseEventHandler<HTMLElement>;
  className?: string;
  testId?: string;
  hasWhiteBackground?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  children: ReactNode;
}

export function TextBadge({
  href,
  onClick,
  className,
  testId,
  hasWhiteBackground = false,
  disabled = false,
  type = "button",
  children,
}: TextBadgeProps) {
  const classes = joinClasses(
    hasWhiteBackground
      ? "bg-white text-teal-600 hover:bg-slate-50"
      : "bg-teal-600 text-white shadow hover:bg-teal-700",
    "inline-flex items-center rounded-full border-0 px-4 py-3 font-bold transition pointer-events-auto",
    disabled
      ? "cursor-not-allowed opacity-50 hover:bg-teal-600 hover:ring-0"
      : "cursor-pointer hover:ring hover:ring-teal-500/25 focus-visible:outline-none focus-visible:ring focus-visible:ring-teal-500/50",
    className,
  );

  if (href && !disabled) {
    return (
      <Link
        href={href}
        data-testid={testId}
        onClick={onClick}
        className={classes}
      >
        {children}
      </Link>
    );
  }

  return (
    <button
      type={type}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className={classes}
    >
      {children}
    </button>
  );
}
