export function aud(n: number | null | undefined) {
  if (n == null) return "";
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 }).format(n);
}

export function usd(n: number) {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "USD", currencyDisplay: "code", maximumFractionDigits: 2 }).format(n).replace("USD", "US$").replace("US$ ", "US$");
}

export function when(iso: string) {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Brisbane",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export const STATUS_LABEL: Record<string, string> = {
  idea: "Idea",
  pitching: "Pitch in progress",
  active: "Active",
  paused: "Paused",
  archived: "Archived",
};
