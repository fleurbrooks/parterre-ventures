import { BRAND } from "@/lib/brand";

/** The garden-plan mark: a parterre seen from above inside a round glass dome. */
export function Logo({ size = 28, reversed = false }: { size?: number; reversed?: boolean }) {
  const main = reversed ? "#FFFFFF" : BRAND.teal;
  const soft = reversed ? "#7FA8A3" : BRAND.tealSoft;
  const centre = reversed ? BRAND.teal : BRAND.paper;
  const seed = reversed ? "#D9C29C" : BRAND.brass;
  return (
    <svg width={size} height={size} viewBox="0 0 132 132" aria-hidden="true">
      <circle cx="66" cy="66" r="58" fill="none" stroke={main} strokeWidth={size < 32 ? 8 : 5} />
      <circle cx="66" cy="44" r="18" fill={main} />
      <circle cx="88" cy="66" r="18" fill={soft} />
      <circle cx="66" cy="88" r="18" fill={main} />
      <circle cx="44" cy="66" r="18" fill={soft} />
      <circle cx="66" cy="66" r="10" fill={centre} />
      <circle cx="66" cy="66" r="5.5" fill={seed} />
    </svg>
  );
}
