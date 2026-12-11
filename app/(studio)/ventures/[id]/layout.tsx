import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { accentFor } from "@/lib/journey";
import { SubNav } from "@/components/SubNav";
import { Pathway } from "@/components/Pathway";
import { loadPathway } from "@/lib/pathway";
import { PmPanel } from "@/components/PmPanel";
import { MessageCard, type Msg } from "@/components/Message";
import { askPm } from "@/app/pathway-actions";
import { createAdminClient } from "@/lib/supabase/admin";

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
  if (canTalk) {
    const { data } = await createAdminClient()
      .from("messages")
      .select("id,parent_id,author_type,author_id,agent_name,body,blocks,responses,created_at,profiles:author_id(full_name,email)")
      .eq("venture_id", id)
      .is("task_id", null)
      .order("created_at", { ascending: false })
      .limit(30);
    const rows = (data ?? []) as unknown as Msg[];
    const ids = new Set(rows.map((m) => m.id));
    const replies = new Map<string, Msg[]>();
    for (const m of [...rows].reverse()) if (m.parent_id && ids.has(m.parent_id)) replies.set(m.parent_id, [...(replies.get(m.parent_id) ?? []), m]);
    feed = { top: rows.filter((m) => !m.parent_id || !ids.has(m.parent_id)).slice(0, 5), replies };
  }
  const accent = accentFor(v);
  const base = `/ventures/${id}`;
  const items = [
    { href: base, label: "Home", exact: true },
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
