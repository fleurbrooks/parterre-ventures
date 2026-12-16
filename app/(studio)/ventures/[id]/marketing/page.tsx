import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { addLogEntry, createPost, movePost, removeLogEntry, updateLogResult } from "@/app/money-marketing-actions";
import { CHANNELS, addDays, brisbaneDate, brisbaneTime, dayLabel, mondayOf, type BrandKit, type LogEntry, type Plan, type Post } from "@/lib/marketing";
import { PostCalendar, type CalPost } from "@/components/PostCalendar";
import { GuideStrip, type GuideItem } from "@/components/GuideStrip";
import { AskPmButton } from "@/components/AskPmButton";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Marketing" };

const SAVED: Record<string, string> = { brand: "Brand kit saved.", plan: "Marketing plan saved." };

/** Marketing: the brand, the plan, a calendar of posts and a log of what went out. */
export default async function Marketing({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ week?: string; saved?: string }> }) {
  const { id } = await params;
  const { week, saved } = await searchParams;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("marketing", "view")) notFound();
  const canEdit = access.can("marketing", "edit");

  const today = brisbaneDate(new Date());
  const start = mondayOf(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const from = new Date(`${start}T00:00:00+10:00`).toISOString();
  const to = new Date(`${addDays(start, 7)}T00:00:00+10:00`).toISOString();

  const [kitRes, planRes, weekRes, ideasRes, logRes, upcomingRes] = await Promise.all([
    supabase.from("brand_kits").select("*").eq("venture_id", id).maybeSingle(),
    supabase.from("marketing_plans").select("*").eq("venture_id", id).maybeSingle(),
    supabase.from("posts").select("*").eq("venture_id", id).gte("scheduled_for", from).lt("scheduled_for", to),
    supabase.from("posts").select("*").eq("venture_id", id).is("scheduled_for", null).order("created_at"),
    supabase.from("marketing_log").select("*").eq("venture_id", id).order("happened_on", { ascending: false }).order("created_at", { ascending: false }).limit(30),
    supabase.from("posts").select("id,status,scheduled_for").eq("venture_id", id).neq("status", "posted").gte("scheduled_for", new Date().toISOString()).lte("scheduled_for", new Date(Date.now() + 14 * 864e5).toISOString()),
  ]);
  if (kitRes.error) return <NotReady />;
  const kit = kitRes.data as BrandKit | null;
  const plan = planRes.data as Plan | null;
  const log = (logRes.data ?? []) as LogEntry[];
  const upcoming = (upcomingRes.data ?? []) as { status: string }[];
  const toCal = (p: Post): CalPost => ({
    id: p.id,
    title: p.title,
    channel: p.channel,
    status: p.status,
    date: p.scheduled_for ? brisbaneDate(p.scheduled_for) : null,
    time: p.scheduled_for ? brisbaneTime(p.scheduled_for) : null,
    byPm: p.added_by_type === "pm",
  });
  const posts = [...((weekRes.data ?? []) as Post[]), ...((ideasRes.data ?? []) as Post[])].map(toCal);

  // The guide.
  const hasKit = !!kit && !!(kit.voice || kit.colours?.length || kit.tagline);
  const hasPlan = !!plan && !!(plan.goal || plan.channels?.length);
  const drafts = upcoming.filter((p) => p.status === "draft" || p.status === "idea").length;
  const ready = upcoming.filter((p) => p.status === "ready").length;
  const done: string[] = [];
  if (hasKit) done.push("brand kit");
  if (hasPlan) done.push("marketing plan");
  if (log.length) done.push(`${log.length} logged`);
  const now = !hasKit
    ? "Set the brand kit: colours, type and the voice everything follows"
    : !hasPlan
      ? "Write the marketing plan: the goal, who it's for, which channels"
      : drafts
        ? `Finish ${drafts} ${drafts === 1 ? "post" : "posts"} planned for the next two weeks`
        : ready
          ? `${ready} ${ready === 1 ? "post is" : "posts are"} ready to go out this fortnight`
          : "Plan the next two weeks of posts";
  const next = !hasPlan ? "Plan the first two weeks of posts" : log.length ? "Add results to the log as posts settle" : "Log the first post and how it did";
  const guide: GuideItem[] = [
    { label: "Done", text: done.length ? done.join(", ").replace(/^./, (c) => c.toUpperCase()) : "Nothing yet. Start with the brand kit." },
    { label: "Now", text: now },
    { label: "Next", text: next },
    !hasKit
      ? { label: "Suggested", text: "Your PM can draft the brand kit from the pitch for you to refine.", action: <AskPmButton prompt="Please draft the brand kit for this venture in Marketing (colours, fonts, voice, audience, words to avoid), from what we know so far.">Ask your PM</AskPmButton> }
      : { label: "Suggested", text: "Have your PM draft next week's posts in the brand voice.", action: <AskPmButton prompt="Please draft next week's posts in the Marketing calendar, in our brand voice and following the plan.">Ask your PM</AskPmButton> },
  ];
  const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });

  return (
    <div className="stack" style={{ gap: 36 }}>
      <section className="spread">
        <div className="stack" style={{ gap: 6 }}>
          <h2>Marketing</h2>
          <p className="muted">The brand, the plan, every post and how it did, in one place.</p>
        </div>
        {canEdit && (
          <a className="btn" href="#new-post">
            Plan a post
          </a>
        )}
      </section>
      {saved && SAVED[saved] && (
        <p className="sent-note" role="status">
          {SAVED[saved]}
        </p>
      )}

      <GuideStrip items={guide} />

      <section className="mk-top">
        <div className="card stack" style={{ gap: 10 }}>
          <div className="spread" style={{ alignItems: "baseline" }}>
            <h3>Brand kit</h3>
            {canEdit && (
              <Link href={`/ventures/${id}/marketing/brand`} className="small">
                {hasKit ? "Edit" : "Start it"}
              </Link>
            )}
          </div>
          {hasKit ? (
            <>
              {kit!.colours?.length > 0 && (
                <div className="swatches" aria-label="Brand colours">
                  {kit!.colours.map((c) => (
                    <i key={c.hex} style={{ background: c.hex }} title={c.name || c.hex} />
                  ))}
                </div>
              )}
              {kit!.tagline && <p className="h-serif" style={{ fontSize: 20 }}>{kit!.tagline}</p>}
              {kit!.voice && <p className="voice">“{kit!.voice}”</p>}
              {(kit!.heading_font || kit!.body_font) && (
                <p className="small muted">
                  Type: {[kit!.heading_font && `${kit!.heading_font} for headings`, kit!.body_font && `${kit!.body_font} for text`].filter(Boolean).join(", ")}
                </p>
              )}
              {kit!.audience && <p className="small muted">For: {kit!.audience}</p>}
              {kit!.avoid && <p className="small muted">Avoid: {kit!.avoid}</p>}
              {kit!.canva_url && (
                <p>
                  <a className="btn ghost" href={kit!.canva_url} target="_blank" rel="noreferrer">
                    Open in Canva
                  </a>
                </p>
              )}
            </>
          ) : (
            <p className="muted">The look and voice every post, page and design follows: colours, type, how it speaks and who it speaks to.</p>
          )}
        </div>
        <div className="card stack" style={{ gap: 10 }}>
          <div className="spread" style={{ alignItems: "baseline" }}>
            <h3>Marketing plan</h3>
            {canEdit && (
              <Link href={`/ventures/${id}/marketing/plan`} className="small">
                {hasPlan ? "Edit" : "Write it"}
              </Link>
            )}
          </div>
          {hasPlan ? (
            <>
              {plan!.goal && <p>{plan!.goal}</p>}
              {plan!.channels?.length > 0 && (
                <div className="row" style={{ gap: 6 }}>
                  {plan!.channels.map((c) => (
                    <span key={c} className="pill">
                      {c}
                    </span>
                  ))}
                </div>
              )}
              {plan!.campaigns?.length > 0 && (
                <div className="rows">
                  {plan!.campaigns.map((c) => {
                    const live = (!c.starts || c.starts <= today) && (!c.ends || c.ends >= today);
                    return (
                      <div key={c.name}>
                        <span>
                          {c.name}
                          {c.goal && <span className="sub">{c.goal}</span>}
                        </span>
                        <span className="meta">{c.starts ? `${fmtDay(c.starts)}${c.ends ? ` to ${fmtDay(c.ends)}` : ""}` : ""}{live && c.starts ? " · on now" : ""}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <p className="muted">What marketing should achieve, who it's for, which channels, the key messages and the campaigns with their dates.</p>
          )}
        </div>
      </section>

      <section className="stack" style={{ gap: 14 }} aria-labelledby="cal">
        <div className="spread" style={{ alignItems: "baseline" }}>
          <h3 id="cal">Week of {dayLabel(start, "long").replace(/^\w+ /, "")}</h3>
          <nav className="row" style={{ gap: 6 }} aria-label="Weeks">
            <Link className="btn ghost" href={`/ventures/${id}/marketing?week=${addDays(start, -7)}#cal`}>
              Previous
            </Link>
            {start !== mondayOf(today) && (
              <Link className="btn ghost" href={`/ventures/${id}/marketing#cal`}>
                This week
              </Link>
            )}
            <Link className="btn ghost" href={`/ventures/${id}/marketing?week=${addDays(start, 7)}#cal`}>
              Next
            </Link>
          </nav>
        </div>
        <PostCalendar key={start} ventureId={id} days={days} today={today} posts={posts} canEdit={canEdit} move={movePost.bind(null, id)} />
        <div className="legend small muted">
          <span className="st-idea">Idea</span>
          <span className="st-draft">Draft</span>
          <span className="st-ready">Ready to post</span>
          <span className="st-posted">Posted</span>
        </div>
      </section>

      {canEdit && (
        <form id="new-post" action={createPost.bind(null, id)} className="card stack" style={{ maxWidth: 760 }} data-draft={`post-new-${id}`}>
          <h3>Plan a post</h3>
          <input type="hidden" name="open" value="1" />
          <div className="form-grid">
            <label className="wide">
              What it's about
              <input name="title" required placeholder="For example: Why we cold-press" />
            </label>
            <label>
              Where
              <select name="channel" defaultValue={plan?.channels?.[0] ?? "Instagram"}>
                {CHANNELS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Day (leave empty for an idea)
              <input type="date" name="date" min={today} />
            </label>
            <label>
              Time
              <input type="time" name="time" defaultValue="19:00" />
            </label>
            <label>
              Stage
              <select name="status" defaultValue="draft">
                <option value="idea">Idea</option>
                <option value="draft">Draft</option>
                <option value="ready">Ready to post</option>
              </select>
            </label>
          </div>
          <div>
            <SubmitButton pending="Saving…">Save and write it</SubmitButton>
          </div>
        </form>
      )}

      <section className="stack" style={{ gap: 14 }} aria-labelledby="log">
        <h3 id="log" className="section-title">
          Log: what went out and how it did
        </h3>
        {log.length === 0 && <p className="muted">Nothing logged yet. Posts land here when they're marked as posted; add anything else (emails, events, samples sent) below.</p>}
        {log.length > 0 && (
          <div className="scroll">
            <table className="ledger">
              <thead>
                <tr>
                  <th>When</th>
                  <th>What went out</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {log.map((l) => (
                  <tr key={l.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtDay(l.happened_on)}</td>
                    <td>
                      {l.post_id ? <Link href={`/ventures/${id}/marketing/posts/${l.post_id}`}>{l.title}</Link> : l.title}
                      {l.channel && <span className="sub">{l.channel}</span>}
                    </td>
                    <td>
                      {canEdit ? (
                        <form action={updateLogResult.bind(null, id, l.id)} className="row log-result" style={{ gap: 6, flexWrap: "nowrap" }}>
                          <input name="result" defaultValue={l.result ?? ""} placeholder="Reach, saves, clicks, sales…" aria-label={`Result of ${l.title}`} data-nodraft />
                          <SubmitButton className="btn quiet" pending="…">
                            Save
                          </SubmitButton>
                        </form>
                      ) : (
                        (l.result ?? <span className="muted">–</span>)
                      )}
                    </td>
                    {canEdit && (
                      <td className="acts">
                        <form action={removeLogEntry.bind(null, id, l.id)}>
                          <SubmitButton className="btn quiet" pending="…">
                            Remove
                          </SubmitButton>
                        </form>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canEdit && (
          <details className="fold">
            <summary className="small">Log something else</summary>
            <form action={addLogEntry.bind(null, id)} className="form-grid" style={{ marginTop: 12, maxWidth: 760 }} data-draft={`log-new-${id}`}>
              <label className="wide">
                What went out
                <input name="title" required placeholder="For example: Samples to 5 local salons" />
              </label>
              <label>
                When
                <input type="date" name="happened_on" defaultValue={today} />
              </label>
              <label>
                Where
                <select name="channel" defaultValue="">
                  <option value="">–</option>
                  {CHANNELS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="wide">
                Result so far
                <input name="result" placeholder="2 replies, 1 wants stock" />
              </label>
              <div>
                <SubmitButton pending="Adding…">Add to the log</SubmitButton>
              </div>
            </form>
          </details>
        )}
      </section>
    </div>
  );
}

function NotReady() {
  return (
    <div className="card wash stack">
      <h2>Marketing is almost ready</h2>
      <p className="muted">It needs one database update to switch on: update-11-money-marketing.sql, pasted into Supabase’s SQL editor.</p>
    </div>
  );
}
