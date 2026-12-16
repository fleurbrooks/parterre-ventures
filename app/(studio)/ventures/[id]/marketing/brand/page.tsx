import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { saveBrandKit } from "@/app/money-marketing-actions";
import type { BrandKit } from "@/lib/marketing";
import { MediaUploader } from "@/components/MediaUploader";
import { AskPmButton } from "@/components/AskPmButton";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Brand kit" };

/** The venture's identity: what every post, page and design follows. */
export default async function Brand({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("marketing", "edit")) notFound();
  const { data } = await supabase.from("brand_kits").select("*").eq("venture_id", id).maybeSingle();
  const kit = (data ?? {}) as Partial<BrandKit>;
  let logo: string | null = null;
  if (kit.logo_file_id) {
    const { data: f } = await supabase.from("venture_files").select("storage_path").eq("id", kit.logo_file_id).maybeSingle();
    if (f?.storage_path) logo = (await supabase.storage.from("venture-files").createSignedUrl(f.storage_path, 3600)).data?.signedUrl ?? null;
  }
  const colours = [...(kit.colours ?? []), ...Array(6).fill({ hex: "", name: "" })].slice(0, 6) as { hex: string; name?: string }[];

  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="stack" style={{ gap: 6 }}>
        <Link href={`/ventures/${id}/marketing`} className="small">
          ← Marketing
        </Link>
        <h2>Brand kit</h2>
        <p className="muted">The look and voice everything follows. Your PM uses it for every post, page and design it drafts.</p>
        <div>
          <AskPmButton prompt="Please draft (or refresh) the brand kit in Marketing from what we know: colours, fonts, voice, audience and words to avoid.">Ask your PM to draft it</AskPmButton>
        </div>
      </section>

      <section className="card stack" style={{ maxWidth: 760, gap: 12 }}>
        <h3>Logo</h3>
        {logo ? <img src={logo} alt="Logo" className="logo-preview" /> : <p className="muted small">No logo yet.</p>}
        <MediaUploader ventureId={id} logo label={logo ? "Replace the logo" : "Add the logo"} />
      </section>

      <form action={saveBrandKit.bind(null, id)} className="card stack" style={{ maxWidth: 760 }} data-draft={`brand-${id}`}>
        <label>
          Tagline
          <input name="tagline" defaultValue={kit.tagline ?? ""} placeholder="One line that says what it is" />
        </label>
        <fieldset className="colours">
          <legend>Colours</legend>
          {colours.map((c, i) => (
            <div key={i} className="colour-row">
              <input type="color" name="colour" defaultValue={c.hex || "#ffffff"} aria-label={`Colour ${i + 1}`} data-nodraft />
              <input name="colour_name" defaultValue={c.name ?? ""} placeholder={i === 0 ? "Main colour, e.g. Rosehip" : "Name (optional)"} aria-label={`Name of colour ${i + 1}`} data-nodraft />
            </div>
          ))}
          <p className="small muted">White swatches with no name are left out.</p>
        </fieldset>
        <div className="form-grid">
          <label>
            Heading font
            <input name="heading_font" defaultValue={kit.heading_font ?? ""} placeholder="For example Cormorant" />
          </label>
          <label>
            Text font
            <input name="body_font" defaultValue={kit.body_font ?? ""} placeholder="For example Karla" />
          </label>
        </div>
        <label>
          Voice: how it speaks
          <textarea name="voice" rows={3} defaultValue={kit.voice ?? ""} placeholder="Quiet, botanical, honest. We say what is in the bottle and why." />
        </label>
        <label>
          Who it speaks to
          <textarea name="audience" rows={2} defaultValue={kit.audience ?? ""} placeholder="Women 30 to 50 who read labels" />
        </label>
        <label>
          Words and claims to avoid
          <textarea name="avoid" rows={2} defaultValue={kit.avoid ?? ""} placeholder="Miracle claims, before-and-after photos" />
        </label>
        <label>
          Canva brand kit or folder link (optional)
          <input name="canva_url" type="url" defaultValue={kit.canva_url ?? ""} placeholder="https://www.canva.com/…" />
        </label>
        <div>
          <SubmitButton pending="Saving…">Save the brand kit</SubmitButton>
        </div>
      </form>
    </div>
  );
}
