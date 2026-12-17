"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export default function FlowDialog({ label, onDismiss, children }: {
  label: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={onDismiss}
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
      className="fixed inset-0 m-0 open:flex h-dvh max-h-none w-full max-w-none items-center justify-center bg-transparent p-3 text-inherit backdrop:bg-[#0c0910]/80 backdrop:backdrop-blur-sm sm:p-6"
    >
      {children}
    </dialog>
  );
}
