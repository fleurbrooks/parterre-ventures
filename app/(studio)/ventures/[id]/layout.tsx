import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { accentFor } from "@/lib/journey";
import { SubNav } from "@/components/SubNav";
import { Pathway } from "@/components/Pathway";
import { loadPathway } from "@/lib/pathway";
import { PmPanel } from "@/components/PmPanel";
import { MessageCard, type Msg } from "@/components/Message";
import { askPm, nudgePm } from "@/app/pathway-actions";
import { after } from "next/server";
import { alignVenture } from "@/lib/ai/align";
import { SubmitButton } from "@/components/SubmitButton";
import { AutoRefresh } from "@/components/AutoRefresh";
import { createAdminClient } from "@/lib/supabase/admin";

// Answers sent from any page (the Ask your PM panel, one-tap questions) start the PM from that page, so give every page time for it.
export const maxDuration = 300;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireProfile();
  const { data } = await supabase.from("ventures").select("name").eq("id", id).maybeSingle();
  return { title: data?.name ?? "Venture" };
}

/** Every venture is its own site: its own colour, name and menu, inside the Parterre bar. */
export default async function VentureSite({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("*").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);
  const seePath = access.can("tasks", "view");
  const modules = seePath ? await loadPathway(supabase, id) : [];
  const canPlan = access.can("tasks", "edit") && v.status !== "archived";
  const canTalk = access.can("conversation", "edit") && v.status !== "archived";
  // The latest of the conversation, for the "Ask your PM" panel. Access was checked above.
  let feed: { top: Msg[]; replies: Map<string, Msg[]> } | null = null;
  let latest: Msg | null = null;
  if (canTalk) {
    const { data } = await createAdminClient()
      .from("messages")
      .select("id,parent_id,author_type,author_id,agent_name,body,blocks,responses,created_at,profiles:author_id(full_name,email)")
      .eq("venture_id", id)
      .is("task_id", null)
      .order("created_at", { ascending: false })
      .limit(30);
    const rows = (data ?? []) as unknown as Msg[];
    latest = rows[0] ?? null;
    const ids = new Set(rows.map((m) => m.id));
    const replies = new Map<string, Msg[]>();
    for (const m of [...rows].reverse()) if (m.parent_id && ids.has(m.parent_id)) replies.set(m.parent_id, [...(replies.get(m.parent_id) ?? []), m]);
    feed = { top: rows.filter((m) => !m.parent_id || !ids.has(m.parent_id)).slice(0, 5), replies };
  }
  // Has someone's latest message gone unanswered? Then offer to have the PM answer now.
  const ageMin = latest ? (Date.now() - new Date(latest.created_at).getTime()) / 60_000 : 0;
  const unanswered = !!latest && latest.author_type === "user" && ((!v.pm_busy && ageMin > 2) || (v.pm_busy && ageMin > 8));
  const replying = !!latest && latest.author_type === "user" && v.pm_busy && !unanswered;
  // A light weekly check that the site still matches where things are up to (claimed once, run in the background).
  if (access.isOwner && v.pathway_status === "live" && "aligned_at" in v && !v.pm_busy) {
    const due = !v.aligned_at || Date.now() - new Date(v.aligned_at).getTime() > 7 * 24 * 60 * 60_000;
    if (due) after(() => alignVenture(id));
  }
  const accent = accentFor(v);
  const base = `/ventures/${id}`;
  const items = [
    { href: base, label: "Home", exact: true },
    ...(access.can("money", "view") ? [{ href: `${base}/money`, label: "Money" }] : []),
    ...(access.can("marketing", "view") ? [{ href: `${base}/marketing`, label: "Marketing" }, { href: `${base}/design`, label: "Design" }] : []),
    ...(access.can("conversation", "view") ? [{ href: `${base}/conversation`, label: "PM chats" }] : []),
    ...(access.can("tasks", "view") || access.can("deliverables", "view") ? [{ href: `${base}/work`, label: "All work" }] : []),
    ...(access.can("deliverables", "view") ? [{ href: `${base}/files`, label: "Files" }] : []),
    { href: `${base}/team`, label: "Team" },
    ...(access.isOwner ? [{ href: `${base}/settings`, label: "Settings" }] : []),
  ];

  return (
    <div
      className="stack"
      style={{ gap: 36, ["--accent" as string]: accent, ["--wash" as string]: `color-mix(in srgb, ${accent} 9%, #fff)`, ["--bed-mid" as string]: `color-mix(in srgb, ${accent} 35%, #fff)`, ["--bed-soft" as string]: `color-mix(in srgb, ${accent} 12%, #fff)` }}
    >
      <header className="stack" style={{ gap: 18 }}>
        <div className="stack" style={{ gap: 8 }}>
          {v.one_liner && <p className="eyebrow">{v.one_liner}</p>}
          <h1>{v.name}</h1>
        </div>
        {items.length > 1 && <SubNav items={items} />}
      </header>
      {replying && (
        <p className="row small muted no-print" style={{ gap: 10, margin: 0 }} role="status">
          <AutoRefresh active ms={4000} />
          <span className="dot live" /> Your PM is writing a reply to your last message. It usually takes a minute or two.
        </p>
      )}
      {unanswered && (
        <form action={nudgePm.bind(null, id)} className="card wash row no-print" style={{ gap: 14, alignItems: "center", justifyContent: "space-between" }} role="status">
          <span>Your PM hasn&apos;t answered your last message yet.</span>
          <SubmitButton pending="Asking…" className="btn">
            Ask it to answer now
          </SubmitButton>
        </form>
      )}
      {seePath ? (
        <div className="venture-grid">
          <Pathway ventureId={id} modules={modules} canTick={canPlan} canPlan={canPlan} status={v.pathway_status ?? "none"} />
          <div className="venture-main stack" style={{ gap: 36 }}>
            {children}
          </div>
        </div>
      ) : (
        children
      )}
      {feed && (
        <PmPanel ventureId={id} busy={!!v.pm_busy} partTitles={Object.fromEntries(modules.map((m) => [m.id, m.title]))} ask={askPm.bind(null, id)}>
          {feed.top.length === 0 ? (
            <p className="muted small">Nothing here yet. Ask your first question above.</p>
          ) : (
            feed.top.map((m) => (
              <MessageCard key={m.id} m={m} replies={feed.replies.get(m.id) ?? []} meId={profile.id} ventureId={id} canAnswer={canTalk} isOwner={access.isOwner} />
            ))
          )}
        </PmPanel>
      )}
    </div>
  );
}
