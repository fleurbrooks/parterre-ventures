/**
 * Money for one venture: what goes out, what could come in, and when it pays back.
 * Pure functions, shared by the server pages, the PM and the live sliders in the browser.
 */

export type Template = "product" | "digital" | "service" | "project" | "spend";
export type Drivers = {
  price: number; //         what one sale (or one customer a month) brings in, AUD
  unit_cost: number; //     what one sale costs to make or deliver, AUD
  units: number; //         sales in the first selling month
  growth_pct: number; //    growth in sales each month, %
  other_monthly: number; // running costs not already listed as monthly costs, AUD
  start_month: number; //   months of setting up before the first sale
};
export type Scenario = "cautious" | "expected" | "hopeful";
export type Item = {
  id: string;
  title: string;
  kind: "one_off" | "monthly" | "income";
  category: string | null;
  amount_aud: number;
  status: "planned" | "approved" | "paid" | "declined";
  spent_on: string | null;
  note: string | null;
  approval_id: string | null;
  file_id: string | null;
  added_by_type: "person" | "pm";
  created_at: string;
};
export type Model = { template: Template; drivers: Drivers; budget_aud: number | null; note: string | null };

export const TEMPLATES: { key: Template; name: string; for: string }[] = [
  { key: "product", name: "Selling a product", for: "Physical products: face oil, drink drops, balloons." },
  { key: "digital", name: "Digital products", for: "Downloads, courses, templates: almost no cost per sale." },
  { key: "service", name: "Clients or members", for: "Monthly clients, bookings, memberships." },
  { key: "project", name: "A place or big project", for: "Build first, open later: capital up front, income once it opens." },
  { key: "spend", name: "Just track spending", for: "Research or early ideas with no income yet." },
];

/** Plain labels for each driver, shaped to the kind of venture. */
export function driverLabels(t: Template): Record<keyof Drivers, string> {
  const base = {
    price: "Price per sale",
    unit_cost: "Cost per sale",
    units: "Sales in the first month",
    growth_pct: "Growth each month",
    other_monthly: "Other monthly running costs",
    start_month: "Months before the first sale",
  };
  if (t === "service") return { ...base, price: "Fee per client a month", unit_cost: "Cost per client a month", units: "Clients in the first month", growth_pct: "New clients, growth each month" };
  if (t === "project") return { ...base, price: "Income per visitor or booking", unit_cost: "Cost per visitor or booking", units: "Visitors or bookings, first month open", start_month: "Months before it opens" };
  if (t === "digital") return { ...base, unit_cost: "Fees per sale (payments, platform)" };
  return base;
}

/** Slider ranges that suit each kind of venture. */
export function driverRanges(t: Template): Record<keyof Drivers, [number, number, number]> {
  const big = t === "project";
  return {
    price: big ? [10, 2000, 10] : t === "service" ? [10, 2000, 5] : [1, 300, 1],
    unit_cost: big ? [0, 1500, 10] : t === "service" ? [0, 1500, 5] : [0, 200, 0.5],
    units: big ? [0, 5000, 10] : [0, 2000, 5],
    growth_pct: [0, 30, 1],
    other_monthly: big ? [0, 200000, 500] : [0, 10000, 25],
    start_month: [0, 36, 1],
  };
}

export const DEFAULT_DRIVERS: Record<Template, Drivers> = {
  product: { price: 45, unit_cost: 14, units: 40, growth_pct: 8, other_monthly: 150, start_month: 2 },
  digital: { price: 19, unit_cost: 2, units: 30, growth_pct: 10, other_monthly: 40, start_month: 1 },
  service: { price: 120, unit_cost: 30, units: 5, growth_pct: 10, other_monthly: 200, start_month: 1 },
  project: { price: 180, unit_cost: 60, units: 300, growth_pct: 4, other_monthly: 25000, start_month: 18 },
  spend: { price: 0, unit_cost: 0, units: 0, growth_pct: 0, other_monthly: 0, start_month: 0 },
};

/** Cautious and hopeful move the two most uncertain numbers: how many sell, and how fast it grows. */
export const SCENARIOS: Record<Scenario, { label: string; units: number; growth: number }> = {
  cautious: { label: "Cautious", units: 0.6, growth: 0.5 },
  expected: { label: "Expected", units: 1, growth: 1 },
  hopeful: { label: "Hopeful", units: 1.4, growth: 1.4 },
};

export function cleanDrivers(raw: unknown, t: Template): Drivers {
  const d = (raw ?? {}) as Partial<Record<keyof Drivers, unknown>>;
  const def = DEFAULT_DRIVERS[t];
  const n = (k: keyof Drivers) => {
    const v = Number(d[k]);
    return Number.isFinite(v) && v >= 0 ? v : def[k];
  };
  return { price: n("price"), unit_cost: n("unit_cost"), units: n("units"), growth_pct: n("growth_pct"), other_monthly: n("other_monthly"), start_month: Math.round(n("start_month")) };
}

const live = (i: Item) => i.status !== "declined";

export function totals(items: Item[], aiMonthlyAud = 0) {
  const out = items.filter((i) => live(i) && i.kind === "one_off");
  const monthly = items.filter((i) => live(i) && i.kind === "monthly");
  const income = items.filter((i) => live(i) && i.kind === "income");
  const sum = (xs: Item[]) => xs.reduce((a, i) => a + Number(i.amount_aud), 0);
  return {
    spent: sum(out.filter((i) => i.status === "paid")),
    toSpend: sum(out.filter((i) => i.status !== "paid")),
    upfront: sum(out),
    monthly: sum(monthly) + aiMonthlyAud,
    income: sum(income.filter((i) => i.status === "paid")),
    incomeAll: sum(income),
    waiting: items.filter((i) => i.status === "planned" && i.approval_id).length,
  };
}

/**
 * Cash month by month: start with the upfront outlay (less any one-off income), then each month
 * add sales profit and take away running costs. Sales start after the set-up months.
 */
export function project(drivers: Drivers, scenario: Scenario, upfront: number, monthlyListed: number, oneOffIncome = 0, months = 24) {
  const s = SCENARIOS[scenario];
  let cash = -upfront + oneOffIncome;
  let units = drivers.units * s.units;
  const growth = (drivers.growth_pct * s.growth) / 100;
  const running = drivers.other_monthly + monthlyListed;
  const points = [cash];
  let payback: number | null = cash >= 0 && upfront > 0 ? 0 : null;
  let yearOne = 0;
  let lowest = cash;
  for (let m = 1; m <= months; m++) {
    const selling = m > drivers.start_month;
    const profit = (selling ? units * (drivers.price - drivers.unit_cost) : 0) - running;
    cash += profit;
    if (m <= 12) yearOne += profit;
    if (selling) units *= 1 + growth;
    points.push(cash);
    lowest = Math.min(lowest, cash);
    if (payback === null && cash >= 0 && m > drivers.start_month) payback = m;
  }
  const margin = drivers.price > 0 ? (drivers.price - drivers.unit_cost) / drivers.price : 0;
  const perSale = drivers.price - drivers.unit_cost;
  const breakEvenSales = perSale > 0 ? Math.ceil(running / perSale) : null;
  return { points, payback, yearOne, lowest, margin, breakEvenSales, running };
}

export const aud = (n: number, cents = false) => {
  const v = Math.abs(n);
  const s = v.toLocaleString("en-AU", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  return `${n < 0 ? "−" : ""}$${s}`;
};

/** How far ahead to look: places and big projects take years to pay back. */
export const horizonFor = (t: Template) => (t === "project" ? 60 : 24);
export const paybackLabel = (payback: number | null, t: Template) => (payback === null ? `Not in ${horizonFor(t) / 12} years` : payback === 0 ? "Paid back" : `Month ${payback}`);

/** Rough AUD for a US-dollar AI bill, for display only. */
export const USD_TO_AUD = 1.55;
