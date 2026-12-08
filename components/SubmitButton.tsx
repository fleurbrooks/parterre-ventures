"use client";
import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  pending,
  className = "btn",
}: {
  children: React.ReactNode;
  pending?: string;
  className?: string;
}) {
  const s = useFormStatus();
  return (
    <button className={className} disabled={s.pending}>
      {s.pending ? (pending ?? "Saving…") : children}
    </button>
  );
}
