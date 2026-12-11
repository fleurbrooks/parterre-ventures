import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { EXPERTS } from "@/lib/pathway";
import { renderMarkdown } from "@/lib/markdown";
import { personaOf } from "@/lib/ai/experts";
import { addPlaybookNote, removePlaybookNote, sendExpertMessage } from "@/app/experts-actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { DraftText } from "@/components/Draft";
import { SubmitButton } from "@/components/SubmitButton";
import { when } from "@/lib/format";

type Msg = { id: string; role: "user" | "expert"; body: string; suggestion: string | null; created_at: string };
type Note = { id: string; body: string; venture_ids: string[] | null; created_at: string };

/** One expert: who they are, where they work, their playbook, and a direct conversation. */
export default async function Expert({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ problem?: string; added?: string; note?: string }> }) {
  const { key } = await params;
  const { problem, added, note: prefill } = await searchParams;
  const e = EXPERTS[key];
  const persona = personaOf(key);
  if (!e || !persona) notFound();
  const { supabase } = await requireOwner();
  const [{ data: ventures }, { data: mods }, msgRes, noteRes] = await Promise.all([
    supabase.from("ventures").select("id,name").neq("status", "archived").order("created_at"),
    supabase.from("pathway_modules").select("id,venture_id,title").eq("expert", key),
    supabase.from("expert_messages").select("id,role,body,suggestion,created_at").eq("expert", key).order("created_at", { ascending: false }).limit(40),
    supabase.from("expert_notes").select("id,body,venture_ids,created_at").eq("expert", key).order("created_at", { ascending: false }),
  ]);
  if (msgRes.error || noteRes.error) {
    return (
      <section className="card stack" style={{ maxWidth: 720 }}>
        <h2>One quick database update first</h2>
        <p className="muted">The Experts room needs its tables. Run update-8-pm-digest.sql in Supabase&apos;s SQL editor, then come back.</p>
      </section>
    );
  }
  const vname = new Map((ventures ?? []).map((v) => [v.id, v.name]));
  const msgs = ((msgRes.data ?? []) as Msg[]).reverse();
  const notes = (noteRes.data ?? []) as Note[];
  const waiting = msgs.length > 0 && msgs[msgs.length - 1].role === "user" && Date.now() - new Date(msgs[msgs.length - 1].created_at).getTime() < 5 * 60_000;
  const lastSuggestion = [...msgs].reverse().find((m) => m.role === "expert" && m.suggestion)?.suggestion ?? "";
  const leads = (mods ?? []).filter((m) => vname.has(m.venture_id));

  return (
    <div className="stack" style={{ gap: 32 }}>
      <AutoRefresh active={waiting} ms={3000} />
      <p className="small">
        <Link href="/experts">All experts</Link>
      </p>
      <section className="row" style={{ gap: 18, alignItems: "flex-start" }}>
        <span className="av" style={{ background: e.color, width: 64, height: 64, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontWeight: 700, fontSize: 20, flex: "none" }}>
          {e.short}
        </span>
        <div className="stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: "clamp(32px,4vw,44px)" }}>{e.name}</h1>
          <p className="lede" style={{ fontSize: 20 }}>{e.angle}</p>
          <p className="small muted" style={{ margin: 0 }}>How they work: {persona}</p>
        </div>
      </section>

      <div className="two">
        <section className="stack" style={{ gap: 14, minWidth: 0 }} aria-labelledby="talk">
          <h2 id="talk" className="h-serif">Talk with your {e.name}</h2>
          <form action={sendExpertMessage.bind(null, key)} className="stack" style={{ gap: 10 }}>
            <DraftText id="expert-body" draftKey={`expert-${key}`} name="body" required rows={4} placeholder="Ask how they approach something, or bring an idea you came across…" />
            <div className="row" style={{ gap: 12 }}>
              <SubmitButton pending="Sending…">Send</SubmitButton>
              {problem === "send" && <span className="small" style={{ color: "var(--alert)" }}>That didn&apos;t send. Please try again.</span>}
              {waiting && (
                <span className="row small muted" style={{ gap: 8 }}>
                  <span className="dot live" /> Thinking it through…
                </span>
              )}
            </div>
          </form>
          <div className="messages" id="latest">
            {msgs.length === 0 && <p className="muted">No conversation yet. Ask anything, for example &quot;How would you approach the first month for A Life I Love?&quot;</p>}
            {[...msgs].reverse().map((m) => (
              <article key={m.id} className={`message${m.role === "user" ? " mine" : " agent"}`}>
                <header className="who">
                  <span className="name">{m.role === "user" ? "You" : e.name}</span>
                  <span className="time">{when(m.created_at)}</span>
                </header>
                <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.body) }} />
                {m.suggestion && (
                  <div className="card wash" style={{ padding: "12px 14px", gap: 8 }}>
                    <p className="eyebrow" style={{ margin: 0 }}>Suggested playbook note</p>
                    <p style={{ margin: 0 }}>{m.suggestion}</p>
                    <Link href={`/experts/${key}?note=${encodeURIComponent(m.suggestion)}#playbook`} className="small">
                      Add to playbook
                    </Link>
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>

        <aside className="stack" style={{ gap: 24, minWidth: 0 }}>
          <section id="playbook" className="card stack" aria-labelledby="pb">
            <h2 id="pb" className="h-serif" style={{ fontSize: 24 }}>Playbook</h2>
            <p className="small muted" style={{ margin: 0 }}>Guidance this expert and every PM follow, on the ventures you choose.</p>
            {added && <p className="small" style={{ color: "var(--accent)", margin: 0 }}>Added to the playbook.</p>}
            {notes.length === 0 && <p className="muted small" style={{ margin: 0 }}>Nothing yet.</p>}
            <div className="rows">
              {notes.map((n) => (
                <div key={n.id} style={{ alignItems: "flex-start" }}>
                  <span>
                    {n.body}
                    <span className="sub">{n.venture_ids ? n.venture_ids.map((id) => vname.get(id) ?? "a venture").join(", ") : "All ventures"}</span>
                  </span>
                  <form action={removePlaybookNote.bind(null, key, n.id)} className="meta">
                    <button className="btn quiet" style={{ color: "var(--muted)" }}>Remove</button>
                  </form>
                </div>
              ))}
            </div>
            <form action={addPlaybookNote.bind(null, key)} className="stack" style={{ gap: 10, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
              <label>
                Add guidance
                <textarea name="note" rows={3} required defaultValue={prefill ?? lastSuggestion} />
              </label>
              <fieldset className="q" style={{ gap: 6 }}>
                <legend className="small" style={{ fontWeight: 600 }}>Use it on</legend>
                <label className="check" style={{ fontWeight: 400 }}>
                  <input type="radio" name="scope" value="all" defaultChecked /> All ventures
                </label>
                <label className="check" style={{ fontWeight: 400 }}>
                  <input type="radio" name="scope" value="some" /> Only these:
                </label>
                <div className="stack" style={{ gap: 4, paddingLeft: 26 }}>
                  {(ventures ?? []).map((v) => (
                    <label key={v.id} className="check" style={{ fontWeight: 400 }}>
                      <input type="checkbox" name="ventures" value={v.id} /> {v.name}
                    </label>
                  ))}
                </div>
                {problem === "choose" && <span className="small" style={{ color: "var(--alert)" }}>Tick at least one venture.</span>}
              </fieldset>
              <label className="check" style={{ fontWeight: 400 }}>
                <input type="checkbox" name="act" /> Ask those PMs to act on it now (about US$0.10 to 0.30 per venture)
              </label>
              <div>
                <SubmitButton pending="Adding…">Add to playbook</SubmitButton>
              </div>
            </form>
          </section>

          <section className="card stack">
            <h3>Where they&apos;re working</h3>
            {key === "pm" ? (
              <p className="small muted" style={{ margin: 0 }}>Every venture has its own Project Manager.</p>
            ) : leads.length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>Not leading a part of any pathway yet. PMs call them in when a step needs them.</p>
            ) : (
              <div className="rows">
                {leads.map((m) => (
                  <Link key={m.id} href={`/ventures/${m.venture_id}/pathway/${m.id}`}>
                    <span>{m.title}</span>
                    <span className="meta">{vname.get(m.venture_id)}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
