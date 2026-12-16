import Link from "next/link";
import { after } from "next/server";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { EXPERTS, expertFor, isTeamStep } from "@/lib/pathway";
import { renderMarkdown } from "@/lib/markdown";
import { askAboutStep, rewriteGuide, takeStep, tickGuideItem, tickStep } from "@/app/pathway-actions";
import { writeStepGuide, type Guide } from "@/lib/ai/guide";
import { StepTick } from "@/components/Pathway";
import { AutoRefresh } from "@/components/AutoRefresh";
import { PrintButton } from "@/components/PrintButton";
import { SubmitButton } from "@/components/SubmitButton";

export const maxDuration = 300;
export const metadata = { title: "Step guide" };

type Row = {
  id: string;
  title: string;
  why: string | null;
  minutes: number | null;
  owner_label: string | null;
  owner_user_id: string | null;
  done: boolean;
  guide: (Guide & { pending?: boolean }) | null;
  guide_checked: number[] | null;
  module_id: string;
  pathway_modules: { id: string; title: string; expert: string | null } | null;
};

const duration = (m: number | null) => (!m ? null : m < 60 ? `About ${m} minutes` : m < 120 ? "About an hour" : `About ${Math.round(m / 60)} hours`);

/** One pathway step as its own page: who has it, a step-by-step guide to tick, and a place to ask. */
export default async function StepGuide({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("tasks", "view")) notFound();
  const { data, error } = await supabase
    .from("pathway_steps")
    .select("id,title,why,minutes,owner_label,owner_user_id,done,guide,guide_checked,module_id,pathway_modules(id,title,expert)")
    .eq("id", sid)
    .eq("venture_id", id)
    .maybeSingle();
  if (error) {
    return (
      <section className="card stack" style={{ maxWidth: 720 }}>
        <h2>One quick database update first</h2>
        <p className="muted">Step guides need a small addition to the database. Run update-13-step-guides.sql in Supabase&apos;s SQL editor, then come back here.</p>
      </section>
    );
  }
  if (!data) notFound();
  const s = data as unknown as Row;
  const canEdit = access.can("tasks", "edit");
  const canTalk = access.can("conversation", "edit");
  const team = isTeamStep(s);
  const expert = EXPERTS[expertFor(s, s.pathway_modules?.expert ?? null)] ?? EXPERTS.pm;
  const guide = s.guide && !s.guide.pending ? s.guide : null;
  const writing = !guide;
  if (writing && canEdit) after(() => writeStepGuide(id, sid));
  const checked = new Set(s.guide_checked ?? []);

  // Who can take it on: the founder, the venture's members, or the AI team.
  const admin = createAdminClient();
  const [{ data: owner }, { data: members }] = await Promise.all([
    admin.from("profiles").select("id,full_name,email").eq("is_owner", true).limit(1).maybeSingle(),
    admin.from("venture_members").select("profiles:user_id(id,full_name,email)").eq("venture_id", id),
  ]);
  const people = [owner, ...((members ?? []) as unknown as { profiles: { id: string; full_name: string | null; email: string } | null }[]).map((m) => m.profiles)]
    .filter((p): p is { id: string; full_name: string | null; email: string } => !!p)
    .filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i);
  const nameOf = (p: { full_name: string | null; email: string }) => (p.full_name ?? p.email.split("@")[0]).split(" ")[0];
  const base = `/ventures/${id}`;

  return (
    <div className="stack" style={{ gap: 26 }}>
      {writing && <AutoRefresh active ms={4000} />}
      <section className="stack" style={{ gap: 10 }}>
        <p className="eyebrow">
          {s.pathway_modules ? <Link href={`${base}/pathway/${s.pathway_modules.id}`}>{s.pathway_modules.title}</Link> : "Pathway"} · Step
        </p>
        <h2 style={{ margin: 0 }}>{s.title}</h2>
        {s.why && <p className="lede" style={{ fontSize: 19, margin: 0 }}>{s.why}</p>}
        <div className="row" style={{ gap: 10, alignItems: "center" }}>
          <span className="person" style={{ padding: "6px 12px 6px 6px" }}>
            <span className="av" style={{ background: team ? expert.color : "#7A3B3B" }}>{team ? expert.short : (s.owner_label ?? "?").slice(0, 1).toUpperCase()}</span>
            <span>
              <b>{team ? `Your team · ${expert.name}` : (s.owner_label ?? "Someone")}</b>
              {duration(s.minutes) && <span className="sub">{duration(s.minutes)}</span>}
            </span>
          </span>
          {s.done && <span className="pill">Done</span>}
        </div>
      </section>

      {canEdit && !s.done && (
        <form action={takeStep.bind(null, id, sid)} className="card stack no-print" style={{ gap: 10 }}>
          <p className="eyebrow" style={{ margin: 0 }}>Who takes this on</p>
          <div className="row" style={{ gap: 8 }}>
            <button className={`option${team ? " on" : ""}`} name="taker" value="team" aria-pressed={team}>
              The team ({expert.name})
            </button>
            {people.map((p) => {
              const on = !team && (s.owner_user_id === p.id || (!s.owner_user_id && (s.owner_label ?? "").toLowerCase() === nameOf(p).toLowerCase()));
              return (
                <button key={p.id} className={`option${on ? " on" : ""}`} name="taker" value={`user:${p.id}`} aria-pressed={on}>
                  {p.id === profile.id ? "Me" : nameOf(p)}
                </button>
              );
            })}
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            {team ? "The team does this one and ticks it off. Take it on yourself any time." : "Hand it to the team and it starts straight away."}
          </p>
        </form>
      )}

      <section className="stack" style={{ gap: 12 }}>
        <div className="spread" style={{ alignItems: "baseline" }}>
          <h2 className="section-title" style={{ flex: 1 }}>
            {team ? "How the team will do it" : "Your step-by-step guide"}
          </h2>
          {guide && (
            <span className="no-print">
              <PrintButton />
            </span>
          )}
        </div>
        {writing ? (
          <div className="card wash" role="status">
            <p className="row" style={{ gap: 10, margin: 0 }}>
              <span className="dot live" /> Your {expert.name} is writing the guide for this step. It takes under a minute, and this page updates by itself.
            </p>
          </div>
        ) : (
          <>
            {guide!.done_looks_like && (
              <p style={{ margin: 0 }}>
                <b>Done looks like:</b> {guide!.done_looks_like}
              </p>
            )}
            <ol className="guide-steps">
              {guide!.steps.map((g, i) => (
                <li key={i} className={checked.has(i) ? "on" : undefined}>
                  {canEdit ? (
                    <form action={tickGuideItem.bind(null, id, sid, i)}>
                      <button aria-pressed={checked.has(i)}>
                        <StepTick on={checked.has(i)} />
                        <span>
                          <span className="g-title">
                            {i + 1}. {g.title}
                          </span>
                          <span className="g-detail" dangerouslySetInnerHTML={{ __html: renderMarkdown(g.detail) }} />
                        </span>
                      </button>
                    </form>
                  ) : (
                    <span className="static">
                      <StepTick on={checked.has(i)} />
                      <span>
                        <span className="g-title">
                          {i + 1}. {g.title}
                        </span>
                        <span className="g-detail" dangerouslySetInnerHTML={{ __html: renderMarkdown(g.detail) }} />
                      </span>
                    </span>
                  )}
                </li>
              ))}
            </ol>
            {guide!.prepared && (
              <div className="card wash">
                <p className="eyebrow" style={{ margin: 0 }}>Already prepared by the team</p>
                <div dangerouslySetInnerHTML={{ __html: renderMarkdown(guide!.prepared) }} />
              </div>
            )}
            {guide!.tips && (
              <p className="small muted" style={{ margin: 0 }}>
                <b>Tip:</b> {guide!.tips}
              </p>
            )}
          </>
        )}
      </section>

      {canEdit && (
        <div className="row no-print" style={{ gap: 12 }}>
          <form action={tickStep.bind(null, id, sid, !s.done)}>
            <SubmitButton pending="Saving…" className={s.done ? "btn ghost" : "btn"}>
              {s.done ? "Reopen this step" : "Mark this step done"}
            </SubmitButton>
          </form>
          {guide && (
            <form action={rewriteGuide.bind(null, id, sid)}>
              <SubmitButton pending="Starting again…" className="btn ghost">
                Write the guide again
              </SubmitButton>
            </form>
          )}
        </div>
      )}

      {canTalk && (
        <form action={askAboutStep.bind(null, id, sid)} className="card stack no-print">
          <h3 style={{ margin: 0 }}>Ask about this step</h3>
          <textarea name="body" rows={3} required placeholder="Stuck, unsure, or want it done differently? Ask here." aria-label="Your question about this step" />
          <div>
            <SubmitButton pending="Sending…" className="btn outline">
              Ask the team
            </SubmitButton>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Your PM answers with the {expert.name}, usually within two minutes, in PM chats.</p>
        </form>
      )}
    </div>
  );
}
