import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_DRIVERS, USD_TO_AUD, horizonFor, aud, cleanDrivers, project, totals, type Item, type Template } from "@/lib/money";
import { addFinanceItem, removeFinanceItem, saveFinanceModel, setFinanceStatus, setFinanceStatusForm } from "@/app/money-marketing-actions";
import { MoneyBoard } from "@/components/MoneyBoard";
import { GuideStrip, type GuideItem } from "@/components/GuideStrip";
import { AskPmButton } from "@/components/AskPmButton";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Money" };

const KIND_LABEL = { one_off: "One-off", monthly: "Monthly", income: "Income" } as const;
const STATUS_LABEL = { planned: "Planned", approved: "Approved", paid: "Paid", declined: "Not going ahead" } as const;
const CATEGORIES = ["Stock and making", "Packaging", "Design and brand", "Marketing", "Software and apps", "Legal and admin", "Professional advice", "Equipment", "Property and build", "Other"];

/** Money: what goes out, what could come in, and when it pays back. */
export default async function Money({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ add?: string }> }) {
  const { id } = await params;
  const { add } = await searchParams;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("money", "view")) notFound();
  const canEdit = access.can("money", "edit");
  const canAdd = access.can("money", "propose");
  const owner = access.isOwner;

  const [itemsRes, modelRes] = await Promise.all([
    supabase.from("finance_items").select("*").eq("venture_id", id).order("created_at"),
    supabase.from("finance_models").select("*").eq("venture_id", id).maybeSingle(),
  ]);
  if (itemsRes.error) return <NotReady />;
  const items = (itemsRes.data ?? []) as Item[];
  const model = modelRes.data as { template: Template; drivers: unknown; budget_aud: number | null } | null;
  const template: Template = model?.template ?? "product";
  const drivers = model ? cleanDrivers(model.drivers, template) : DEFAULT_DRIVERS[template];

  // AI running costs this month, for people who can see costs.
  let aiAud = 0;
  if (access.can("costs", "view")) {
    const start = new Date();
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
    const { data } = await createAdminClient().from("ai_usage").select("cost_usd").eq("venture_id", id).gte("created_at", start.toISOString());
    aiAud = (data ?? []).reduce((a, r) => a + Number(r.cost_usd), 0) * USD_TO_AUD;
  }
  const t = totals(items);
  const p = project(drivers, "expected", t.upfront, t.monthly + aiAud, t.incomeAll, horizonFor(template));

  // The guide: done, now, next and one suggestion, from where things stand.
  const done: string[] = [];
  if (items.length) done.push(`${items.length} ${items.length === 1 ? "item" : "items"} listed`);
  if (model) done.push(template === "spend" ? "tracking spend" : "projection set up");
  if (model?.budget_aud) done.push("budget set");
  const planned = items.filter((i) => i.status === "planned");
  const waitingMine = owner ? items.filter((i) => i.status === "planned" && i.approval_id).length : 0;
  const now = !model
    ? "Choose how this venture makes money, then move the sliders to fit"
    : !items.length
      ? "List what you'll need to spend: stock, design, apps, advice"
      : waitingMine
        ? `${waitingMine} ${waitingMine === 1 ? "cost is" : "costs are"} waiting for your yes in Approvals`
        : planned.length
          ? `Firm up ${planned.length} planned ${planned.length === 1 ? "cost" : "costs"} with real quotes`
          : "Mark costs as paid as they go out";
  const next = !model?.budget_aud ? "Set a budget for the next 90 days" : template === "spend" ? "Keep spending inside the budget" : "Check the Cautious scenario still works";
  const suggestion: GuideItem =
    template === "spend"
      ? { label: "Suggested", text: "When an income idea firms up, switch to a projection to see when it pays back.", action: <AskPmButton prompt="Looking at Money: which way of making money fits this venture, and what numbers should I start the projection with?">Ask your PM</AskPmButton> }
      : p.payback === null
        ? { label: "Suggested", text: `On these numbers it doesn't pay back within ${horizonFor(template) / 12} years. Your PM can suggest what to change.`, action: <AskPmButton prompt="Looking at Money: on the expected numbers this doesn't pay back in the time shown. What are the most realistic ways to change that?">Ask your PM</AskPmButton> }
        : drivers.price > 0 && p.margin < 0.5 && template === "product"
          ? { label: "Suggested", text: `The margin on each sale is ${Math.round(p.margin * 100)}%. Ask your PM how to lift it.`, action: <AskPmButton prompt="Looking at Money: how could we lift the margin on each sale, through price, cost or pack size?">Ask your PM</AskPmButton> }
          : { label: "Suggested", text: "Have your PM check these numbers against real quotes and prices.", action: <AskPmButton prompt="Looking at Money: please check the projection against what we know (quotes, competitor prices) and update anything that looks off.">Ask your PM</AskPmButton> };
  const guide: GuideItem[] = [
    { label: "Done", text: done.length ? done.join(", ").replace(/^./, (c) => c.toUpperCase()) : "Nothing yet. Start with the projection below." },
    { label: "Now", text: now },
    { label: "Next", text: next },
    suggestion,
  ];

  const save = saveFinanceModel.bind(null, id);
  const groups: [string, Item[]][] = [
    ["One-off costs", items.filter((i) => i.kind === "one_off")],
    ["Monthly costs", items.filter((i) => i.kind === "monthly")],
    ["Income", items.filter((i) => i.kind === "income")],
  ];

  return (
    <div className="stack" style={{ gap: 36 }}>
      <section className="spread">
        <div className="stack" style={{ gap: 6 }}>
          <h2>Money</h2>
          <p className="muted">What goes out, what could come in, and when it pays back. All amounts in AUD.</p>
        </div>
        {canAdd && (
          <a className="btn" href="#add">
            Add a cost or income
          </a>
        )}
      </section>

      <GuideStrip items={guide} />

      <MoneyBoard
        template={template}
        drivers={drivers}
        budget={model?.budget_aud ? Number(model.budget_aud) : null}
        spent={t.spent}
        toSpend={t.toSpend}
        upfront={t.upfront}
        monthlyListed={t.monthly + aiAud}
        oneOffIncome={t.incomeAll}
        canEdit={canEdit}
        save={save}
      />

      <section className="stack" style={{ gap: 18 }} aria-labelledby="ledger">
        <h3 id="ledger" className="section-title">
          Everything in and out
        </h3>
        {items.length === 0 && aiAud === 0 && <p className="muted">Nothing listed yet. Add the first cost below, or ask your PM to list the likely startup costs.</p>}
        {groups.map(([name, rows]) =>
          rows.length === 0 && !(name === "Monthly costs" && aiAud > 0) ? null : (
            <div key={name} className="stack" style={{ gap: 4 }}>
              <h4 className="ledger-head">{name}</h4>
              <div className="scroll">
                <table className="ledger">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Status</th>
                      <th className="n">Amount</th>
                      {(canEdit || canAdd) && <th aria-label="Actions" />}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((i) => (
                      <tr key={i.id} className={i.status === "declined" ? "declined" : undefined}>
                        <td>
                          {i.title}
                          <span className="sub">
                            {[i.category, i.spent_on && new Date(`${i.spent_on}T12:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" }), i.added_by_type === "pm" ? "added by your PM" : null, i.note].filter(Boolean).join(" · ")}
                          </span>
                        </td>
                        <td>
                          <span className={`chip st-${i.status}`}>{STATUS_LABEL[i.status]}</span>
                        </td>
                        <td className="n">
                          {aud(Number(i.amount_aud), Number(i.amount_aud) % 1 !== 0)}
                          {i.kind === "monthly" && <span className="sub">a month</span>}
                        </td>
                        {(canEdit || canAdd) && (
                          <td className="acts">
                            {owner ? (
                              <form action={setFinanceStatusForm.bind(null, id, i.id)} className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                                <select name="status" defaultValue={i.status} aria-label={`Status of ${i.title}`}>
                                  {Object.entries(STATUS_LABEL).map(([k, l]) => (
                                    <option key={k} value={k}>
                                      {l}
                                    </option>
                                  ))}
                                </select>
                                <SubmitButton className="btn quiet" pending="…">
                                  Set
                                </SubmitButton>
                              </form>
                            ) : (
                              canEdit && i.status === "approved" && (
                                <form action={setFinanceStatus.bind(null, id, i.id, "paid")}>
                                  <SubmitButton className="btn quiet" pending="…">
                                    Mark paid
                                  </SubmitButton>
                                </form>
                              )
                            )}
                            {(owner || (canEdit && i.status === "planned")) && (
                              <form action={removeFinanceItem.bind(null, id, i.id)}>
                                <SubmitButton className="btn quiet" pending="…">
                                  Remove
                                </SubmitButton>
                              </form>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                    {name === "Monthly costs" && aiAud > 0 && (
                      <tr>
                        <td>
                          AI running costs
                          <span className="sub">This month so far, added on its own</span>
                        </td>
                        <td>
                          <span className="chip st-paid">Paid</span>
                        </td>
                        <td className="n">{aud(aiAud, true)}</td>
                        {(canEdit || canAdd) && <td />}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ),
        )}
      </section>

      {canAdd && (
        <form id="add" action={addFinanceItem.bind(null, id)} className="card stack" style={{ maxWidth: 760 }} data-draft={`money-add-${id}`}>
          <h3>Add a cost or income</h3>
          <div className="form-grid">
            <label className="wide">
              What is it
              <input name="title" required placeholder="For example: First batch of 300 bottles" defaultValue={add ?? ""} />
            </label>
            <label>
              Amount (AUD)
              <input name="amount" inputMode="decimal" required placeholder="0" />
            </label>
            <label>
              Kind
              <select name="kind" defaultValue="one_off">
                <option value="one_off">One-off cost</option>
                <option value="monthly">Monthly cost</option>
                <option value="income">Income</option>
              </select>
            </label>
            <label>
              Category
              <select name="category" defaultValue="">
                <option value="">Choose…</option>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select name="status" defaultValue="planned">
                <option value="planned">Planned</option>
                {owner && <option value="approved">Approved</option>}
                <option value="paid">Paid</option>
              </select>
            </label>
            <label>
              Date (if paid)
              <input type="date" name="spent_on" />
            </label>
            <label className="wide">
              Note
              <input name="note" placeholder="Supplier, quote number, anything useful" />
            </label>
          </div>
          <div className="row">
            <SubmitButton pending="Adding…">Add</SubmitButton>
            <span className="small muted">
              Receipts and quotes can go in <Link href={`/ventures/${id}/files`}>Files</Link>.
            </span>
          </div>
        </form>
      )}
    </div>
  );
}

function NotReady() {
  return (
    <div className="card wash stack">
      <h2>Money is almost ready</h2>
      <p className="muted">It needs one database update to switch on: update-11-money-marketing.sql, pasted into Supabase’s SQL editor.</p>
    </div>
  );
}
