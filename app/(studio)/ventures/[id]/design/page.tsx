import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { when } from "@/lib/format";
import { requestDesign, retryDesign, useAsLogo } from "@/app/design-actions";
import { DesignForm } from "@/components/DesignForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { SubmitButton } from "@/components/SubmitButton";
import { ARTWORK_ESTIMATE, DESIGN_KINDS, IMAGE_PRICE, type DesignKind } from "@/lib/design";
import { EXPERTS } from "@/lib/pathway";

export const metadata = { title: "Design" };

type Design = {
  id: string;
  kind: string;
  mode: "artwork" | "image";
  brief: string;
  size_note: string | null;
  count: number;
  status: "working" | "done" | "failed";
  problem: string | null;
  file_ids: string[];
  notes: string | null;
  cost_usd: number;
  requested_by_type: string;
  created_at: string;
};

const PROBLEMS: Record<string, string> = {
  brief: "Tell the designer what you need first.",
  save: "That didn't save. Please try again.",
};

/** The Graphic designer's studio: ask for labels, logos, graphics and mockups, then download, print or refine them. */
export default async function DesignStudio({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ problem?: string; change?: string }> }) {
  const { id } = await params;
  const { problem, change } = await searchParams;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("marketing", "view")) notFound();
  const canEdit = access.can("marketing", "edit");

  const { data, error } = await supabase.from("designs").select("*").eq("venture_id", id).order("created_at", { ascending: false }).limit(40);
  if (error) {
    return (
      <section className="card wash stack">
        <h2>Design is almost ready</h2>
        <p className="muted">It needs one small database update (update-14-designs.sql) before the Graphic designer can start.</p>
      </section>
    );
  }
  const designs = (data ?? []) as Design[];
  const fileIds = designs.flatMap((d) => d.file_ids ?? []);
  const [{ data: fileRows }, { data: refRows }, { data: kit }] = await Promise.all([
    fileIds.length ? supabase.from("venture_files").select("id,name,mime,storage_path").in("id", fileIds) : Promise.resolve({ data: [] }),
    supabase.from("venture_files").select("id,name,mime").eq("venture_id", id).eq("kind", "file").like("mime", "image/%").order("created_at", { ascending: false }).limit(30),
    supabase.from("brand_kits").select("logo_file_id").eq("venture_id", id).maybeSingle(),
  ]);
  const files = new Map(((fileRows ?? []) as { id: string; name: string; mime: string | null; storage_path: string | null }[]).map((f) => [f.id, f]));
  const paths = [...files.values()].map((f) => f.storage_path!).filter(Boolean);
  const signed = new Map<string, string>();
  const downloads = new Map<string, string>();
  if (paths.length) {
    const [{ data: urls }, ...dl] = await Promise.all([
      supabase.storage.from("venture-files").createSignedUrls(paths, 3600),
      ...[...files.values()].filter((f) => f.storage_path).map((f) => supabase.storage.from("venture-files").createSignedUrl(f.storage_path!, 3600, { download: f.name })),
    ]);
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl);
    const withPath = [...files.values()].filter((f) => f.storage_path);
    dl.forEach((r, i) => r.data?.signedUrl && downloads.set(withPath[i].id, r.data.signedUrl));
  }
  const references = ((refRows ?? []) as { id: string; name: string; mime: string }[]).filter((r) => r.mime !== "image/svg+xml").map((r) => ({ id: r.id, name: r.name }));
  const imagesOn = !!process.env.OPENAI_API_KEY;
  const spent = designs.reduce((s, d) => s + Number(d.cost_usd ?? 0), 0);
  const working = designs.some((d) => d.status === "working" && Date.now() - new Date(d.created_at).getTime() < 15 * 60_000);
  const changing = change ? designs.find((d) => d.id === change) : undefined;
  const designer = EXPERTS.design;

  return (
    <>
      <AutoRefresh active={working} ms={5000} />
      <section className="stack" style={{ gap: 6 }}>
        <div className="row" style={{ gap: 12, alignItems: "center" }}>
          <span className="av" style={{ background: designer.color }} aria-hidden="true">
            {designer.short}
          </span>
          <h2 style={{ margin: 0 }}>Design</h2>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Your Graphic designer makes labels, logos, social graphics, packaging and mockups in your brand. Ask here, or just ask your PM and it will brief the designer for you. Everything is saved in Files too.
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          Spent on design so far: US${spent.toFixed(2)}. Print-ready artwork costs {ARTWORK_ESTIMATE}
          {imagesOn ? `; pictures about US$${IMAGE_PRICE.estimatePerImage.toFixed(2)} each` : ""}. It all counts in the venture&apos;s AI costs.
        </p>
      </section>

      {problem && PROBLEMS[problem] && (
        <p className="small" role="alert" style={{ color: "var(--alert)" }}>
          {PROBLEMS[problem]}
        </p>
      )}

      {canEdit && (
        <section className="stack" aria-labelledby="ask-designer" style={{ maxWidth: 760 }}>
          <h3 id="ask-designer" className="section-title">
            {changing ? "Ask for changes" : "Ask the designer"}
          </h3>
          {changing && <p className="small muted" style={{ margin: 0 }}>Changing: {changing.brief.slice(0, 160)}</p>}
          <DesignForm
            key={changing?.id ?? "new"}
            action={requestDesign.bind(null, id)}
            imagesOn={imagesOn}
            references={references}
            artworkCost={`Costs ${ARTWORK_ESTIMATE}`}
            imageCost={`About US$${IMAGE_PRICE.estimatePerImage.toFixed(2)} a picture`}
            start={
              changing
                ? { kind: (changing.kind in DESIGN_KINDS ? changing.kind : "other") as DesignKind, mode: changing.mode, size: changing.mode === "artwork" ? (changing.size_note ?? "") : undefined, based_on: changing.id, brief: "" }
                : undefined
            }
          />
        </section>
      )}

      <section className="stack" aria-labelledby="made" style={{ gap: 18 }}>
        <h3 id="made" className="section-title">
          Made so far
        </h3>
        {designs.length === 0 && <p className="muted">Nothing yet. Ask for your first labels, logo ideas or a social post above.</p>}
        {designs.map((d) => {
          const kind = DESIGN_KINDS[d.kind as DesignKind]?.label ?? "Design";
          const items = (d.file_ids ?? []).map((fid) => files.get(fid)).filter((f): f is NonNullable<typeof f> => !!f);
          return (
            <article key={d.id} id={`d-${d.id}`} className="card stack design-card">
              <header className="row" style={{ gap: 10, justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
                <span className="row" style={{ gap: 8, alignItems: "baseline" }}>
                  <b>{kind}</b>
                  <span className="chip">{d.mode === "image" ? "Pictures" : "Print-ready"}</span>
                  {d.size_note && <span className="small muted">{d.size_note}</span>}
                </span>
                <span className="small muted">
                  {d.requested_by_type === "pm" ? "Briefed by your PM · " : ""}
                  {when(d.created_at)}
                  {d.status === "done" ? ` · US$${Number(d.cost_usd).toFixed(2)}` : ""}
                </span>
              </header>
              <p className="small" style={{ margin: 0 }}>{d.brief}</p>
              {d.status === "working" && (
                <p className="row small muted" role="status" style={{ gap: 8, margin: 0 }}>
                  <span className="dot live" /> The designer is working on it. It usually takes one to three minutes.
                </p>
              )}
              {d.status === "failed" && (
                <form action={retryDesign.bind(null, id, d.id)} className="row" style={{ gap: 12, alignItems: "center" }}>
                  <span className="small" style={{ color: "var(--alert)" }}>{d.problem ?? "That didn't work."}</span>
                  {canEdit && (
                    <SubmitButton pending="Trying again…" className="btn ghost">
                      Try again
                    </SubmitButton>
                  )}
                </form>
              )}
              {d.notes && <p className="small muted" style={{ margin: 0 }}>{d.notes}</p>}
              {items.length > 0 && (
                <div className="design-grid">
                  {items.map((f) => {
                    const src = f.storage_path ? signed.get(f.storage_path) : undefined;
                    return (
                      <figure key={f.id} className="design-item">
                        {src ? <img src={src} alt={f.name} loading="lazy" /> : <div className="design-missing">Preview unavailable</div>}
                        <figcaption>
                          <span className="design-name">{f.name.replace(/\.(svg|png)$/i, "").replace(/-/g, " ")}</span>
                          <span className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                            {downloads.get(f.id) && (
                              <a href={downloads.get(f.id)} className="small">
                                Download
                              </a>
                            )}
                            {src && (
                              <a href={src} target="_blank" rel="noreferrer" className="small">
                                Open full size
                              </a>
                            )}
                            {canEdit && d.kind === "logo" && kit?.logo_file_id !== f.id && (
                              <form action={useAsLogo.bind(null, id, f.id)} style={{ display: "inline" }}>
                                <button className="linkish small">Use as logo</button>
                              </form>
                            )}
                            {kit?.logo_file_id === f.id && <span className="small muted">Your logo</span>}
                          </span>
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              )}
              {d.status === "done" && canEdit && (
                <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
                  <a href={`/ventures/${id}/design?change=${d.id}#ask-designer`} className="btn ghost">
                    Ask for changes
                  </a>
                  {d.mode === "artwork" && <span className="small muted">To print: open full size and print at 100% (actual size), or upload the file to Canva to tweak it.</span>}
                </div>
              )}
            </article>
          );
        })}
      </section>
    </>
  );
}
