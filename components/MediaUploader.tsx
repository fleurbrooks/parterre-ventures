"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { uploadToVenture } from "@/lib/upload";
import { attachMarketingFiles } from "@/app/money-marketing-actions";

/** Add images or video to a post, or the logo to the brand kit. They also appear in Files. */
export function MediaUploader({ ventureId, post, logo, label = "Add images" }: { ventureId: string; post?: string; logo?: boolean; label?: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "uploading" | "error">("idle");
  const [message, setMessage] = useState("");

  async function go(list: FileList | null) {
    const files = Array.from(list ?? []).slice(0, logo ? 1 : 10);
    if (!files.length) return;
    const big = files.find((f) => f.size > 50 * 1024 * 1024);
    if (big) {
      setState("error");
      setMessage(`${big.name} is over 50 MB.`);
      return;
    }
    setState("uploading");
    try {
      const done = await uploadToVenture(ventureId, files);
      const r = await attachMarketingFiles(ventureId, { post, logo }, done);
      if (!r.ok) throw new Error("The files uploaded but couldn't be attached. Please try again.");
      setState("idle");
      if (input.current) input.current.value = "";
      router.refresh();
    } catch (e) {
      setState("error");
      setMessage((e as Error).message || "That didn't upload. Please try again.");
    }
  }

  return (
    <div className="row" style={{ gap: 10 }}>
      <input ref={input} type="file" accept={logo ? "image/*" : "image/*,video/*"} multiple={!logo} hidden onChange={(e) => go(e.target.files)} />
      <button type="button" className="btn ghost" onClick={() => input.current?.click()} disabled={state === "uploading"}>
        {state === "uploading" ? "Uploading…" : label}
      </button>
      {state === "error" && (
        <span className="small" role="status" style={{ color: "var(--alert)" }}>
          {message}
        </span>
      )}
    </div>
  );
}
