import Link from "next/link";
import { EXPERTS } from "@/lib/pathway";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { aud, usd } from "@/lib/format";
import { accentFor, firstName, greeting } from "@/lib/journey";
import { dismissSuggestion, exploreSuggestion } from "@/app/actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { StageBar } from "@/components/StageBar";
import { StudioOverview } from "@/components/StudioOverview";
import { hiddenVentureIds } from "@/lib/hidden";

export const metadata = { title: "The Studio" };

function monthStart() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

const weekAgo = () => new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();

export default async function StudioHome() {
  const { supabase, profile } = await requireProfile();
  const [{ data: ventures }, hidden] = await Promise.all([
    supabase.from("ventures").select("*").neq("status", "archived").order("created_at"),
    hiddenVentureIds(profile.is_owner),
  ]);
  // Ventures the owner has hidden (for example while showing someone the screen) stay off this page.
  const list = (ventures ?? []).filter((v) => !hidden.has(v.id));
  const shown = (vid: string | null) => !vid || !hidden.has(vid);
  // A collaborator on a single venture goes straight to its site.
  if (!profile.is_owner && list.length === 1) redirect(`/ventures/${list[0].id}`);

  const [{ data: pending }, { data: doing }, { data: done }, { data: dels }, { data: sugg }, { data: usage }, { data: settings }, { data: decisions }] = await Promise.all([
    supabase.from("approvals").select("id,venture_id,title,est_cost_aud").eq("status", "pending").order("created_at"),
    supabase.from("tasks").select("venture_id,title").eq("status", "doing").order("updated_at", { ascending: false }),
    supabase.from("tasks").select("id,venture_id,title,updated_at").eq("status", "done").gte("updated_at", weekAgo()).order("updated_at", { ascending: false }).limit(8),
    supabase.from("deliverables").select("id,venture_id,title,created_at").gte("created_at", weekAgo()).order("created_at", { ascending: false }).limit(8),
    supabase.from("suggestions").select("id,venture_id,title,detail,source").eq("status", "open").order("created_at", { ascending: false }).limit(3),
    profile.is_owner ? supabase.from("ai_usage").select("cost_usd").gte("created_at", monthStart()) : Promise.resolve({ data: null }),
    profile.is_owner ? supabase.from("studio_settings").select("monthly_ai_cap_usd").eq("id", 1).maybeSingle() : Promise.resolve({ data: null }),
    profile.is_owner
      ? supabase.from("studio_posts").select("id,venture_id,title,cost_aud").eq("kind", "decision").eq("status", "open").order("created_at")
      : Promise.resolve({ data: [] as { id: string; venture_id: string | null; title: string; cost_aud: number | null }[] }),
  ]);

  const byId = new Map(list.map((v) => [v.id, v]));
  const nowFor = new Map<string, string>();
  for (const t of doing ?? []) if (!nowFor.has(t.venture_id)) nowFor.set(t.venture_id, t.title);
  // Approvals this person can decide (RLS shows a collaborator only their own ventures').
  const { data: mine } = profile.is_owner
    ? { data: null }
    : await supabase.from("venture_members").select("venture_id,permissions").eq("user_id", profile.id);
  const decides = (vid: string) =>
    profile.is_owner || !!mine?.some((m) => m.venture_id === vid && (m.permissions as Record<string, string>)?.approvals === "edit");
  const forYou = [
    ...(decisions ?? []).filter((d) => shown(d.venture_id)).map((d) => ({ id: d.id, venture_id: d.venture_id, title: d.title, est_cost_aud: d.cost_aud, href: `/inbox#d-${d.id}` })),
    ...(pending ?? []).filter((a) => shown(a.venture_id) && decides(a.venture_id)).map((a) => ({ ...a, href: `/ventures/${a.venture_id}` })),
  ];
  const finished = [
    ...(dels ?? []).map((d) => ({ key: `d${d.id}`, vid: d.venture_id, title: d.title, at: d.created_at, href: `/ventures/${d.venture_id}/deliverables/${d.id}` })),
    ...(done ?? []).map((t) => ({ key: `t${t.id}`, vid: t.venture_id, title: t.title, at: t.updated_at, href: `/ventures/${t.venture_id}/work/${t.id}` })),
  ]
    .filter((x) => byId.has(x.vid))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);
  const visibleSugg = (sugg ?? []).filter((g) => shown(g.venture_id));
  const moving = list.filter((v) => v.status !== "paused").length;
  const spend = usage ? usage.reduce((s: number, r: { cost_usd: number }) => s + Number(r.cost_usd), 0) : null;
  const summary = [
    moving ? `${moving} ${moving === 1 ? "venture" : "ventures"} moving` : "Nothing running yet",
    forYou.length ? `${forYou.length} small ${forYou.length === 1 ? "decision" : "decisions"} ready for you` : "nothing waiting on you",
  ].join(", ");

  return (
    <>
      <AutoRefresh active={list.some((v) => v.pm_busy)} />
      <section className="spread" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 10 }}>
          <h1>
            {greeting()}, {firstName(profile)}.
          </h1>
          <p className="lede">{summary}.</p>
        </div>
        {profile.is_owner && (
          <Link href="/ideas/new" className="btn">
            Add an idea
          </Link>
        )}
      </section>

      {forYou.length > 0 && (
        <section className="stack" style={{ gap: 0 }} aria-labelledby="foryou">
          <h2 id="foryou" className="section-title">For you</h2>
          <div className="rows">
            {forYou.map((a) => {
              const v = a.venture_id ? byId.get(a.venture_id) : undefined;
              return (
                <Link key={a.id} href={a.href}>
                  <span className="swatch" style={{ background: v ? accentFor(v) : undefined }} />
                  <span>
                    {a.title}
                    <span className="sub">{v?.name ?? "The Studio"}</span>
                  </span>
                  <span className="meta">{a.est_cost_aud ? aud(Number(a.est_cost_aud)) : "No cost"}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="stack" style={{ gap: 16 }} aria-labelledby="ventures">
        <div className="spread" style={{ alignItems: "baseline" }}>
          <h2 id="ventures" className="section-title">{profile.is_owner ? "Your ventures" : "Your projects"}</h2>
          {profile.is_owner && (
            <span className="row small" style={{ gap: 16 }}>
              <Link href="/showing">Choose what shows</Link>
              <Link href="/manage">Rename, archive or delete</Link>
            </span>
          )}
        </div>
        {list.length === 0 ? (
          <div className="card wash">
            <p className="note">
              {profile.is_owner ? "Add your ideas, one line each, and a Project Manager starts on every one straight away." : "Your projects will appear here."}
            </p>
          </div>
        ) : (
          <div className="grid">
            {list.map((v) => (
              <Link key={v.id} href={`/ventures/${v.id}`} className="card venture-card" style={{ ["--accent" as string]: accentFor(v) }}>
                <div className="row" style={{ gap: 10 }}>
                  <span className="swatch" />
                  <span className="eyebrow">{v.status === "paused" ? "Resting" : v.one_liner ?? "Venture"}</span>
                </div>
                <h3>{v.name}</h3>
                <StageBar stage={v.stage} mini />
                <p>{v.headline ?? (v.pm_busy ? "The pitch is being written." : "Ready for the next step.")}</p>
                <p className="row small muted" style={{ gap: 8, marginTop: "auto" }}>
                  <span className={`dot${v.pm_busy ? " live" : ""}`} />
                  {v.pm_busy ? "Working now" : nowFor.get(v.id) ? `Working now · ${nowFor.get(v.id)}` : "Up to date"}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {profile.is_owner && <StudioOverview supabase={supabase} ventures={list.map((v) => ({ id: v.id, name: v.name }))} />}

      <div className="two">
        {finished.length > 0 ? (
          <section className="stack" style={{ gap: 0 }} aria-labelledby="done">
            <h2 id="done" className="section-title">Done this week</h2>
            <div className="rows">
              {finished.map((x) => (
                <Link key={x.key} href={x.href}>
                  <span className="swatch" style={{ background: accentFor(byId.get(x.vid)!) }} />
                  <span>{x.title}</span>
                  <span className="meta">{byId.get(x.vid)?.name}</span>
                </Link>
              ))}
            </div>
          </section>
        ) : (
          <div />
        )}

        {visibleSugg.length > 0 && (
          <section className="card wash" aria-labelledby="explore">
            <h2 id="explore" className="eyebrow">Worth exploring</h2>
            {visibleSugg.map((g) => (
              <div key={g.id} className="stack" style={{ gap: 6 }}>
                <p className="note" style={{ fontSize: 22 }}>{g.title}</p>
                <p className="small muted">
                  {g.venture_id ? byId.get(g.venture_id)?.name : "From the Studio Mentor"}
                  {g.detail ? ` · ${g.detail}` : ""}
                </p>
                <form className="row" style={{ gap: 4 }}>
                  <button className="btn quiet" style={{ paddingLeft: 0 }} formAction={exploreSuggestion.bind(null, g.id)}>
                    Explore this
                  </button>
                  <button className="btn quiet" style={{ color: "var(--muted)" }} formAction={dismissSuggestion.bind(null, g.id)}>
                    Not now
                  </button>
                </form>
              </div>
            ))}
          </section>
        )}
      </div>

      {profile.is_owner && (
        <section className="card stack" aria-labelledby="experts-strip">
          <div className="spread" style={{ alignItems: "baseline" }}>
            <h2 id="experts-strip" className="h-serif" style={{ fontSize: 24 }}>Your experts</h2>
            <Link href="/experts" className="small">Talk with them</Link>
          </div>
          <p className="small muted" style={{ margin: 0 }}>The AI team behind every venture. Ask how they think, test an idea, or give guidance for one venture or all of them.</p>
          <div className="row" style={{ gap: 8 }}>
            {Object.entries(EXPERTS).map(([k, e]) => (
              <Link key={k} href={`/experts/${k}`} title={e.name} className="expert-dot" style={{ background: e.color }}>
                {e.short}
              </Link>
            ))}
          </div>
        </section>
      )}

      {spend !== null && (
        <p className="small muted">
          AI this month: {usd(spend)}
          {settings ? ` of ${usd(Number(settings.monthly_ai_cap_usd))}` : ""}. Each venture has its own cap in{" "}
          <Link href="/settings">Settings</Link>.
        </p>
      )}
    </>
  );
}
