import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { accentFor } from "@/lib/journey";
import { SubNav } from "@/components/SubNav";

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
  const { data: v } = await supabase.from("ventures").select("id,name,one_liner,brand_color").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);
  const accent = accentFor(v);
  const base = `/ventures/${id}`;
  const items = [
    { href: base, label: "Journey", exact: true },
    ...(access.can("conversation", "view") ? [{ href: `${base}/conversation`, label: "Conversation" }] : []),
    ...(access.can("tasks", "view") || access.can("deliverables", "view") ? [{ href: `${base}/work`, label: "Work" }] : []),
    ...(access.can("deliverables", "view") ? [{ href: `${base}/files`, label: "Files" }] : []),
  ];

  return (
    <div
      className="stack"
      style={{ gap: 36, ["--accent" as string]: accent, ["--wash" as string]: `color-mix(in srgb, ${accent} 9%, #fff)` }}
    >
      <header className="stack" style={{ gap: 18 }}>
        <div className="stack" style={{ gap: 8 }}>
          {v.one_liner && <p className="eyebrow">{v.one_liner}</p>}
          <h1>{v.name}</h1>
        </div>
        {items.length > 1 && <SubNav items={items} />}
      </header>
      {children}
    </div>
  );
}
