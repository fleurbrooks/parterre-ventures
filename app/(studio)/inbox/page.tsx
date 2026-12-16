import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { aud, when } from "@/lib/format";
import { accentFor } from "@/lib/journey";
import { renderMarkdown } from "@/lib/markdown";
import { stillNeedsAnswer, parseBlocks, type Responses } from "@/lib/blocks";
import { ApprovalCard, type Approval } from "@/components/ApprovalCard";
import { DecisionCard } from "@/components/DecisionCard";
import type { Post } from "@/lib/inbox";
import { hiddenVentureIds } from "@/lib/hidden";

export const metadata = { title: "Inbox" };
export const maxDuration = 300;

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000).toISOString();

/** Everything from the ventures in one place: decisions for Fleur, the morning update, and progress. */
export default async function Inbox({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { supabase, profile } = await requireOwner();
  const { v: only } = await searchParams;
  const post = "*,ventures(name,brand_color)";

  const [hidden, { data: ventures }, decRes, apprRes, mornRes, updRes, delsRes, answeredRes, decidedApprRes, pmRes, userRes] = await Promise.all([
    hiddenVentureIds(profile.is_owner),
    supabase.from("ventures").select("id,name,brand_color,status").neq("status", "archived").order("created_at"),
    supabase.from("studio_posts").select(post).eq("kind", "decision").eq("status", "open").order("created_at"),
    supabase.from("approvals").select("*,ventures(name),proposer:proposed_by(full_name,email)").eq("status", "pending").order("created_at"),
    supabase.from("studio_posts").select(post).eq("kind", "morning").order("created_at", { ascending: false }).limit(8),
    (() => {
      const q = supabase.from("studio_posts").select(post).eq("kind", "update").gte("created_at", daysAgo(30)).order("created_at", { ascending: false }).limit(40);
      return only ? q.eq("venture_id", only) : q;
    })(),
    (() => {
      const q = supabase.from("deliverables").select("id,venture_id,title,created_at").gte("created_at", daysAgo(14)).order("created_at", { ascending: false }).limit(20);
      return only ? q.eq("venture_id", only) : q;
    })(),
    supabase.from("studio_posts").select(post).eq("kind", "decision").eq("status", "answered").order("answered_at", { ascending: false }).limit(20),
    supabase.from("approvals").select("id,venture_id,title,status,est_cost_aud,decided_at,decision_note,ventures(name)").neq("status", "pending").order("decided_at", { ascending: false }).limit(20),
    supabase
      .from("messages")
      .select("id,venture_id,parent_id,blocks,responses,created_at")
      .eq("author_type", "pm")
      .not("blocks", "is", null)
      .gte("created_at", daysAgo(21))
      .order("created_at", { ascending: false })
      .limit(120),
    supabase.from("messages").select("venture_id,parent_id,author_type,created_at").eq("author_type", "user").gte("created_at", daysAgo(21)).order("created_at", { ascending: false }).limit(400),
  ]);

  // Ventures the owner has hidden (for example while showing someone the screen) stay out of the Inbox.
  const list = (ventures ?? []).filter((x) => !hidden.has(x.id));
  const byId = new Map(list.map((x) => [x.id, x]));
  const shown = (vid: string | null | undefined) => !vid || !hidden.has(vid);
  // Before the Inbox database update is run, the studio_posts queries fail: show what we can.
  const ready = !decRes.error;
  const decisions = ((decRes.data ?? []) as Post[]).filter((p) => shown(p.venture_id));
  const approvals = ((apprRes.data ?? []) as Approval[]).filter((a) => shown((a as unknown as { venture_id?: string }).venture_id));
  // The morning update covers every venture in one piece of writing, so it waits while any are hidden.
  const mornings = hidden.size ? [] : ((mornRes.data ?? []) as Post[]);
  const answered = ((answeredRes.data ?? []) as Post[]).filter((p) => shown(p.venture_id));

  // Questions from each venture's PM that nobody has answered yet.
  const userMsgs = (userRes.data ?? []) as { venture_id: string; parent_id: string | null; author_type: string; created_at: string }[];
  const pmAsks = new Map<string, { count: number; first: string }>();
  for (const m of pmRes.data ?? []) {
    if (!byId.has(m.venture_id) || !parseBlocks(m.blocks).length) continue;
    if (!stillNeedsAnswer({ ...m, responses: (m.responses ?? {}) as Responses }, userMsgs.filter((u) => u.venture_id === m.venture_id))) continue;
    const cur = pmAsks.get(m.venture_id);
    pmAsks.set(m.venture_id, { count: (cur?.count ?? 0) + 1, first: m.id });
  }

  const feed = [
    ...((updRes.data ?? []) as Post[]).map((p) => ({ key: p.id, vid: p.venture_id, at: p.created_at, title: p.title, body: p.body, href: null as string | null })),
    ...(delsRes.data ?? []).map((d) => ({ key: `d${d.id}`, vid: d.venture_id as string | null, at: d.created_at, title: `Finished: ${d.title}`, body: null, href: `/ventures/${d.venture_id}/deliverables/${d.id}` })),
  ]
    .filter((x) => !x.vid || byId.has(x.vid))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 30);

  const waiting = decisions.length + approvals.length + [...pmAsks.values()].reduce((s, x) => s + x.count, 0);
  const today = mornings[0] && mornings[0].created_at > daysAgo(1) ? mornings[0] : null;
  const earlier = mornings.filter((m) => m !== today);
  const decided = [
    ...answered.map((p) => ({ key: p.id, at: p.answered_at ?? p.created_at, line: <><strong>{p.answer}</strong>: {p.title}{p.ventures ? ` · ${p.ventures.name}` : ""}{p.answer_note ? ` · "${p.answer_note}"` : ""}</>, post: p })),
    ...(decidedApprRes.data ?? []).filter((a) => shown(a.venture_id)).map((a) => ({
      key: a.id,
      at: a.decided_at ?? "",
      line: (
        <>
          <strong>{a.status === "approved" ? "Approved" : a.status === "declined" ? "Not now" : "Talked through"}</strong>: {a.title}
          {(a.ventures as unknown as { name: string } | null)?.name ? ` · ${(a.ventures as unknown as { name: string }).name}` : ""}
          {a.est_cost_aud ? ` · ${aud(Number(a.est_cost_aud))}` : ""}
          {a.decision_note ? ` · "${a.decision_note}"` : ""}
        </>
      ),
      post: null as Post | null,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 20);
  const unsent = answered.filter((p) => !p.picked_up_at);

  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <p className="eyebrow">Inbox</p>
        <h1>{waiting ? `${waiting} ${waiting === 1 ? "thing needs" : "things need"} you` : "Nothing waiting on you"}</h1>
        <p className="lede">Every venture&apos;s decisions, progress and the morning update, in one place. Work carries on while you decide.</p>
      </div>

      {!ready && (
        <div className="card wash">
          <p className="note">The Inbox needs one database update before updates from the venture teams can arrive here. Approvals and questions below still work.</p>
        </div>
      )}

      {today && (
        <section className="card" aria-labelledby="morning">
          <p className="eyebrow">Morning update · {when(today.created_at)}</p>
          <h2 id="morning" style={{ fontSize: 26 }}>{today.title}</h2>
          {today.body && <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(today.body) }} />}
        </section>
      )}

      <section className="stack" style={{ gap: 16 }} aria-labelledby="foryou">
        <h2 id="foryou" className="section-title">Decisions for you</h2>
        {waiting === 0 ? (
          <p className="muted">You&apos;re all caught up. New decisions will appear here, with a recommended answer.</p>
        ) : (
          <div className="grid">
            {decisions.map((p) => (
              <DecisionCard key={p.id} p={p} />
            ))}
            {approvals.map((a) => (
              <ApprovalCard key={a.id} a={a} canDecide />
            ))}
          </div>
        )}
        {pmAsks.size > 0 && (
          <div className="rows">
            {[...pmAsks.entries()].map(([vid, x]) => {
              const v = byId.get(vid)!;
              return (
                <Link key={vid} href={`/ventures/${vid}`}>
                  <span className="swatch" style={{ background: accentFor(v) }} />
                  <span>
                    {x.count === 1 ? "A quick question from the PM" : `${x.count} quick questions from the PM`}
                    <span className="sub">{v.name}</span>
                  </span>
                  <span className="meta">Answer</span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="stack" style={{ gap: 12 }} aria-labelledby="updates">
        <div className="spread" style={{ alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
          <h2 id="updates" className="section-title" style={{ flex: 1 }}>Venture updates</h2>
          <nav className="row small" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Show updates from">
            <Link href="/inbox#updates" className={only ? "pill-btn" : "pill"}>All</Link>
            {list.map((x) => (
              <Link key={x.id} href={`/inbox?v=${x.id}#updates`} className={only === x.id ? "pill" : "pill-btn"}>
                {x.name}
              </Link>
            ))}
          </nav>
        </div>
        {feed.length === 0 ? (
          <p className="muted">No updates yet{only ? " from this venture" : ""}. Progress from every venture will show here as it happens.</p>
        ) : (
          <div className="rows">
            {feed.map((x) => {
              const v = x.vid ? byId.get(x.vid) : null;
              const inner = (
                <>
                  <span className="swatch" style={{ background: v ? accentFor(v) : undefined }} />
                  <span>
                    {x.title}
                    {x.body && <span className="sub prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(x.body) }} />}
                    {v && <span className="sub">{v.name}</span>}
                  </span>
                  <span className="meta">{when(x.at)}</span>
                </>
              );
              return x.href ? (
                <Link key={x.key} href={x.href}>{inner}</Link>
              ) : (
                <div key={x.key}>{inner}</div>
              );
            })}
          </div>
        )}
      </section>

      {unsent.length > 0 && (
        <section className="stack" style={{ gap: 16 }} aria-labelledby="onitsway">
          <h2 id="onitsway" className="section-title">On its way to the team</h2>
          <div className="grid">
            {unsent.map((p) => (
              <DecisionCard key={p.id} p={p} />
            ))}
          </div>
        </section>
      )}

      {decided.length > 0 && (
        <section className="card" aria-labelledby="decided">
          <h2 id="decided">Decided</h2>
          <div className="list">
            {decided.map((d) => (
              <div key={d.key} className="small">
                <span>{d.line}</span>
                <span className="muted">{d.at ? when(d.at) : ""}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {earlier.length > 0 && (
        <section className="stack" style={{ gap: 8 }} aria-labelledby="earlier">
          <h2 id="earlier" className="section-title">Earlier morning updates</h2>
          {earlier.map((m) => (
            <details key={m.id} className="card">
              <summary>
                <strong>{m.title}</strong> <span className="muted small">{when(m.created_at)}</span>
              </summary>
              {m.body && <div className="prose" style={{ marginTop: 10 }} dangerouslySetInnerHTML={{ __html: renderMarkdown(m.body) }} />}
            </details>
          ))}
        </section>
      )}
    </>
  );
}
