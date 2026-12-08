export function Logo({ size = 28, light = true }: { size?: number; light?: boolean }) {
  const a = light ? "#F7F5EF" : "#2F4A3A";
  const c = light ? "#2F4A3A" : "#F7F5EF";
  return (
    <svg width={size} height={size} viewBox="0 0 132 132" aria-hidden="true">
      <rect x="10" y="10" width="50" height="50" rx="10" fill={a} />
      <rect x="72" y="10" width="50" height="50" rx="10" fill="#A9B8A0" />
      <rect x="10" y="72" width="50" height="50" rx="10" fill="#A9B8A0" />
      <rect x="72" y="72" width="50" height="50" rx="10" fill={a} />
      <circle cx="66" cy="66" r="16" fill={c} />
      <circle cx="66" cy="66" r="9" fill="#B8643F" />
    </svg>
  );
}
