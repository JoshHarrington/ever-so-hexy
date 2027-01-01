"use client";

import { useEffect, useId, type ReactNode } from "react";

interface ModalProps {
  title: string;
  dismiss?: () => void;
  panelClassName?: string;
  children: ReactNode;
}

export function Modal({
  title,
  dismiss,
  panelClassName = "max-w-md",
  children,
}: ModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (!dismiss) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        dismiss();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dismiss]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className={[
          "absolute inset-0 bg-gray-900/50",
          dismiss ? "cursor-pointer" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onClick={dismiss}
        aria-hidden="true"
      />
      <div
        className={[
          "relative z-10 w-full rounded-16xl bg-white px-8 py-8 shadow-xl sm:px-10",
          panelClassName,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <h3 id={titleId} className="mb-3 text-3xl font-bold text-slate-900">
          {title}
        </h3>
        {children}
      </div>
    </div>
  );
}
