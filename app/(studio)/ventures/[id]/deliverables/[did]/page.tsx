import Link from "next/link";
import { notFound } from "next/navigation";
import { marked } from "marked";
import { requireProfile } from "@/lib/auth";
import { when } from "@/lib/format";
import { PrintButton } from "@/components/PrintButton";

export default async function Deliverable({ params }: { params: Promise<{ id: string; did: string }> }) {
  const { id, did } = await params;
  const { supabase } = await requireProfile();
  const [{ data: d }, { data: v }] = await Promise.all([
    supabase.from("deliverables").select("*").eq("id", did).eq("venture_id", id).maybeSingle(),
    supabase.from("ventures").select("name").eq("id", id).maybeSingle(),
  ]);
  if (!d || !v) notFound();
  // Escape raw HTML so only markdown formatting is rendered.
  const html = await marked.parse(String(d.body).replace(/</g, "&lt;"));

  return (
    <>
      <div className="spread no-print">
        <Link href={`/ventures/${id}/work`}>← All documents</Link>
        <PrintButton />
      </div>
      <article className="doc">
        <p className="eyebrow">
          {v.name} · {d.kind} · {when(d.created_at)}
        </p>
        <h1>{d.title}</h1>
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </article>
    </>
  );
}
