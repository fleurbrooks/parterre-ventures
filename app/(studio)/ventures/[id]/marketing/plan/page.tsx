import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { saveMarketingPlan } from "@/app/money-marketing-actions";
import { CHANNELS, type Plan } from "@/lib/marketing";
import { AskPmButton } from "@/components/AskPmButton";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Marketing plan" };

/** What marketing should achieve, for whom, where, and the campaigns with their dates. */
export default async function MarketingPlan({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("marketing", "edit")) notFound();
  const { data } = await supabase.from("marketing_plans").select("*").eq("venture_id", id).maybeSingle();
  const plan = (data ?? {}) as Partial<Plan>;
  const chosen = new Set(plan.channels ?? []);
  const campaigns = [...(plan.campaigns ?? []), { name: "" }, { name: "" }].slice(0, Math.max(3, (plan.campaigns?.length ?? 0) + 2));

  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="stack" style={{ gap: 6 }}>
        <Link href={`/ventures/${id}/marketing`} className="small">
          ← Marketing
        </Link>
        <h2>Marketing plan</h2>
        <p className="muted">Keep it short. Your PM plans posts and campaigns from it.</p>
        <div>
          <AskPmButton prompt="Please draft the marketing plan in Marketing: the goal for the next three months, who it's for, the best channels, key messages and two or three campaigns with dates and costs.">Ask your PM to draft it</AskPmButton>
        </div>
      </section>
      <form action={saveMarketingPlan.bind(null, id)} className="card stack" style={{ maxWidth: 760 }} data-draft={`plan-${id}`}>
        <label>
          The goal for the next three months
          <textarea name="goal" rows={2} defaultValue={plan.goal ?? ""} placeholder="200 people on the waitlist and 50 first orders by March" />
        </label>
        <label>
          Who it's for
          <textarea name="audiences" rows={2} defaultValue={plan.audiences ?? ""} placeholder="Women 30 to 50 in Brisbane who read labels; local salons" />
        </label>
        <fieldset className="checks">
          <legend>Channels</legend>
          {CHANNELS.map((c) => (
            <label key={c} className="chan">
              <input type="checkbox" name="channels" value={c} defaultChecked={chosen.has(c)} data-nodraft /> {c}
            </label>
          ))}
        </fieldset>
        <label>
          Key messages
          <textarea name="messages" rows={3} defaultValue={plan.messages ?? ""} placeholder="Cold-pressed in small batches. Every ingredient named and explained." />
        </label>
        <fieldset className="stack" style={{ gap: 14 }}>
          <legend>Campaigns</legend>
          {campaigns.map((c, i) => (
            <div key={i} className="form-grid campaign">
              <label className="wide">
                Name
                <input name="campaign_name" defaultValue={c.name} placeholder={i === 0 ? "Launch week" : ""} data-nodraft />
              </label>
              <label>
                Starts
                <input type="date" name="campaign_starts" defaultValue={c.starts ?? ""} data-nodraft />
              </label>
              <label>
                Ends
                <input type="date" name="campaign_ends" defaultValue={c.ends ?? ""} data-nodraft />
              </label>
              <label className="wide">
                What it should achieve
                <input name="campaign_goal" defaultValue={c.goal ?? ""} data-nodraft />
              </label>
            </div>
          ))}
        </fieldset>
        <div>
          <SubmitButton pending="Saving…">Save the plan</SubmitButton>
        </div>
      </form>
    </div>
  );
}
