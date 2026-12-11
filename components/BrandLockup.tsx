import { Logo } from "@/components/Logo";
import "./brand-lockup.css";

/** The studio's name: "Parterre Ventures" with "The Studio" beneath, beside the garden-plan mark. */
export function BrandLockup({ size = 28, large = false }: { size?: number; large?: boolean }) {
  return (
    <span className={`lockup${large ? " large" : ""}`}>
      <Logo size={size} />
      <span className="lockup-text">
        <span className="lockup-name">Parterre Ventures</span>
        <span className="lockup-sub">The Studio</span>
      </span>
    </span>
  );
}
