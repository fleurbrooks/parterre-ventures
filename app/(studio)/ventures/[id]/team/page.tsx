import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { EXPERTS, expertFor, isMine, isTeamStep, loadPathway, type Step } from "@/lib/pathway";
import { renderMarkdown } from "@/lib/markdown";
import { setHumanExpert } from "@/app/pathway-actions";
import { CopyText } from "@/components/CopyText";

export const metadata = { title: "Team" };

type Human = { id: string; role: string; when_needed: string | null; fee_note: string | null; brief: string | null; status: "suggested" | "engaged" | "parked" };

const initials = (s: string) =>
  s
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Everyone on this venture: the people, the AI experts and the professionals worth considering. */
export default async function Team({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("id,name").eq("id", id).maybeSingle();
  if (!v) notFound(); // Row-level security: only members get this far.
  const access = await ventureAccess(supabase, profile, id);
  const admin = createAdminClient();

  const [{ data: owner }, { data: members }, modules, humansRes] = await Promise.all([
    admin.from("profiles").select("id,full_name,email,is_owner").eq("is_owner", true).limit(1).maybeSingle(),
    admin.from("venture_members").select("user_id,profiles:user_id(id,full_name,email)").eq("venture_id", id),
    access.can("tasks", "view") ? loadPathway(supabase, id) : Promise.resolve([]),
    supabase.from("human_experts").select("id,role,when_needed,fee_note,brief,status").eq("venture_id", id).order("position"),
  ]);
  const people = [
    ...(owner ? [{ name: owner.full_name ?? owner.email.split("@")[0], role: "Founder", color: "#7A3B3B", who: owner }] : []),
    ...((members ?? []) as unknown as { profiles: { id: string; full_name: string | null; email: string } | null }[])
      .filter((m) => m.profiles && m.profiles.id !== owner?.id)
      .map((m) => ({ name: m.profiles!.full_name ?? m.profiles!.email.split("@")[0], role: "Collaborator", color: "#8A5A2B", who: m.profiles! })),
  ];

  // The AI team: the Project Manager, then each expert leading a part of the pathway.
  const leading = new Map<string, string[]>();
  for (const m of modules) {
    const k = m.expert && EXPERTS[m.expert] ? m.expert : "pm";
    leading.set(k, [...(leading.get(k) ?? []), m.title]);
  }
  // Each AI expert's own list: the open team steps it does, in plan order, and how many it has finished.
  const lists = new Map<string, { open: Step[]; done: number }>();
  const peopleLists = new Map<string, Step[]>();
  for (const m of modules)
    for (const st of m.steps) {
      if (isTeamStep(st)) {
        const k = expertFor(st, m.expert);
        const l = lists.get(k) ?? { open: [], done: 0 };
        if (st.done) l.done++;
        else l.open.push(st);
        lists.set(k, l);
        if (!leading.has(k)) leading.set(k, []);
      } else if (!st.done) {
        for (const p of people) if (isMine(st, p.who)) peopleLists.set(p.who.id, [...(peopleLists.get(p.who.id) ?? []), st]);
      }
    }
  const stepLink = (st: Step) => `/ventures/${id}/steps/${st.id}`;
  // The Graphic designer is on every venture's team: every venture needs labels, logos or graphics.
  if (!leading.has("design")) leading.set("design", []);
  const onTeam = ["pm", ...[...leading.keys()].filter((k) => k !== "pm")];
  const onCall = Object.keys(EXPERTS).filter((k) => !onTeam.includes(k));
  const humans = ((humansRes.error ? [] : humansRes.data) ?? []) as Human[];
  const order = { engaged: 0, suggested: 1, parked: 2 };
  humans.sort((a, b) => order[a.status] - order[b.status]);

  return (
    <div className="stack" style={{ gap: 36 }}>
      <section className="stack" style={{ gap: 14 }} aria-labelledby="people">
        <h2 id="people" className="section-title">People</h2>
        <div className="people">
          {people.map((p, i) => (
            <div key={i} className="person">
              <span className="av" style={{ background: p.color }}>{initials(p.name)}</span>
              <span>
                <b>{p.name}</b>
                <span className="sub">{p.role}</span>
                {(peopleLists.get(p.who.id)?.length ?? 0) > 0 && (
                  <span className="sub" style={{ marginTop: 6 }}>
                    {peopleLists.get(p.who.id)!.length} step{peopleLists.get(p.who.id)!.length === 1 ? "" : "s"} with {p.who.id === profile.id ? "you" : p.name.split(" ")[0]}:{" "}
                    {peopleLists.get(p.who.id)!.slice(0, 3).map((st, j) => (
                      <span key={st.id}>
                        {j > 0 && ", "}
                        <Link href={stepLink(st)}>{st.title}</Link>
                      </span>
                    ))}
                    {p.who.id === profile.id && peopleLists.get(p.who.id)!.length > 3 && (
                      <>
                        {" "}
                        · <Link href="/my">See my list</Link>
                      </>
                    )}
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
        {access.isOwner && (
          <p className="small muted">
            Invite someone to work on {v.name} from <Link href="/manage">People</Link>.
          </p>
        )}
      </section>

      <section className="stack" style={{ gap: 14 }} aria-labelledby="ai">
        <h2 id="ai" className="section-title">Your AI team</h2>
        <div className="people">
          {onTeam.map((k) => {
            const e = EXPERTS[k];
            const l = lists.get(k);
            return (
              <div key={k} className="person">
                <span className="av" style={{ background: e.color }}>{e.short}</span>
                <span>
                  <b>{e.name}</b>
                  <span className="sub">{e.angle}</span>
                  {k === "design" && (
                    <span className="sub" style={{ marginTop: 6 }}>
                      <Link href={`/ventures/${id}/design`}>Ask for a design</Link>
                    </span>
                  )}
                  {k !== "pm" && !!leading.get(k)?.length && <span className="sub" style={{ marginTop: 6 }}>Leads: {leading.get(k)!.join(", ")}</span>}
                  {l && (
                    <span className="sub" style={{ marginTop: 6 }}>
                      {l.open.length ? (
                        <>
                          <span style={{ color: "var(--accent)" }}>Now: </span>
                          <Link href={stepLink(l.open[0])}>{l.open[0].title}</Link>
                          {l.open.length > 1 && <> · {l.open.length - 1} more to do</>}
                        </>
                      ) : (
                        "All its steps are done"
                      )}
                      {l.done > 0 && <> · {l.done} done</>}
                    </span>
                  )}
                  {l && l.open.length > 1 && (
                    <details className="mini-list">
                      <summary>Its list</summary>
                      <ol>
                        {l.open.map((st) => (
                          <li key={st.id}>
                            <Link href={stepLink(st)}>{st.title}</Link>
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                </span>
              </div>
            );
          })}
        </div>
        <details className="fold">
          <summary>
            <span style={{ flex: 1 }}>
              <span className="fold-title">Also on call</span>
              <span className="fold-sub">{onCall.map((k) => EXPERTS[k].name).join(", ")}</span>
            </span>
          </summary>
          <div className="fold-body people">
            {onCall.map((k) => (
              <div key={k} className="person">
                <span className="av" style={{ background: EXPERTS[k].color }}>{EXPERTS[k].short}</span>
                <span>
                  <b>{EXPERTS[k].name}</b>
                  <span className="sub">{EXPERTS[k].angle}</span>
                </span>
              </div>
            ))}
          </div>
        </details>
      </section>

      <section className="stack" style={{ gap: 14 }} aria-labelledby="humans">
        <h2 id="humans" className="section-title">Professionals worth considering</h2>
        {humans.length === 0 ? (
          <p className="muted">Your PM suggests professionals here, each with a ready-made brief, once the pathway is planned.</p>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {humans.map((h) => (
              <details key={h.id} className="fold">
                <summary>
                  <span style={{ flex: 1 }}>
                    <span className="fold-title">{h.role}</span>
                    <span className="fold-sub">{h.when_needed}</span>
                  </span>
                  <span className="chip">{h.status === "engaged" ? "On board" : h.status === "parked" ? "Not now" : h.fee_note || "Suggested"}</span>
                </summary>
                <div className="fold-body stack" style={{ gap: 12 }}>
                  {h.fee_note && <p className="small muted" style={{ margin: 0 }}>Rough fees: {h.fee_note}</p>}
                  {h.brief && (
                    <>
                      <p className="eyebrow" style={{ margin: 0 }}>A brief you can send them</p>
                      <div className="prose small" style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 12, padding: "14px 16px" }} dangerouslySetInnerHTML={{ __html: renderMarkdown(h.brief) }} />
                      <CopyText text={h.brief} label="Copy the brief" />
                    </>
                  )}
                  {access.isOwner && (
                    <form className="row" style={{ gap: 6 }}>
                      {h.status !== "engaged" && (
                        <button className="btn outline" formAction={setHumanExpert.bind(null, id, h.id, "engaged")}>
                          We&apos;ve brought one on
                        </button>
                      )}
                      {h.status !== "parked" && (
                        <button className="btn quiet" formAction={setHumanExpert.bind(null, id, h.id, "parked")}>
                          Not now
                        </button>
                      )}
                      {h.status !== "suggested" && (
                        <button className="btn quiet" formAction={setHumanExpert.bind(null, id, h.id, "suggested")}>
                          Back to suggested
                        </button>
                      )}
                    </form>
                  )}
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
