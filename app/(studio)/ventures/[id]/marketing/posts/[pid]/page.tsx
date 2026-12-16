import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { deletePost, markPosted, removePostMedia, updatePost } from "@/app/money-marketing-actions";
import { CHANNELS, POST_STATUS, brisbaneDate, brisbaneTime, dayLabel, niceTime, type BrandKit, type Post } from "@/lib/marketing";
import { CopyText } from "@/components/CopyText";
import { MediaUploader } from "@/components/MediaUploader";
import { AskPmButton } from "@/components/AskPmButton";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Post" };

const SAVED: Record<string, string> = { "1": "Saved.", posted: "Marked as posted and added to the log. Add results there as they come in." };

/** One post: write it, add images, copy it out to post, then mark it posted so it reaches the log. */
export default async function PostPage({ params, searchParams }: { params: Promise<{ id: string; pid: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { id, pid } = await params;
  const { saved } = await searchParams;
  const { supabase, profile } = await requireProfile();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("marketing", "view")) notFound();
  const canEdit = access.can("marketing", "edit");
  const [{ data }, { data: kitRow }] = await Promise.all([
    supabase.from("posts").select("*").eq("id", pid).eq("venture_id", id).maybeSingle(),
    supabase.from("brand_kits").select("voice,avoid").eq("venture_id", id).maybeSingle(),
  ]);
  if (!data) notFound();
  const p = data as Post;
  const kit = kitRow as Pick<BrandKit, "voice" | "avoid"> | null;

  const media: { id: string; name: string; mime: string | null; url: string | null }[] = [];
  if (p.media?.length) {
    const { data: files } = await supabase.from("venture_files").select("id,name,mime,storage_path").in("id", p.media);
    const paths = (files ?? []).map((f) => f.storage_path).filter(Boolean) as string[];
    const { data: urls } = paths.length ? await supabase.storage.from("venture-files").createSignedUrls(paths, 3600) : { data: [] };
    const byPath = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
    for (const mid of p.media) {
      const f = (files ?? []).find((x) => x.id === mid);
      if (f) media.push({ id: f.id, name: f.name, mime: f.mime, url: f.storage_path ? (byPath.get(f.storage_path) ?? null) : null });
    }
  }
  const date = p.scheduled_for ? brisbaneDate(p.scheduled_for) : "";
  const time = p.scheduled_for ? brisbaneTime(p.scheduled_for) : "19:00";
  const when = date ? `${dayLabel(date, "long")}, ${niceTime(time)}` : "No day yet";
  const back = `/ventures/${id}/marketing${date ? `?week=${date}` : ""}#cal`;

  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="stack" style={{ gap: 6 }}>
        <Link href={back} className="small">
          ← Calendar
        </Link>
        <h2>{p.title}</h2>
        <p className="muted">
          {p.channel} · {when} · <span className={`chip st-${p.status}`}>{POST_STATUS[p.status]}</span>
        </p>
      </section>
      {saved && SAVED[saved] && (
        <p className="sent-note" role="status">
          {SAVED[saved]}
        </p>
      )}

      <div className="two">
        <div className="stack" style={{ gap: 22 }}>
          {canEdit ? (
            <form action={updatePost.bind(null, id, pid)} className="card stack" data-draft={`post-${pid}`}>
              <label>
                What it's about
                <input name="title" required defaultValue={p.title} />
              </label>
              <div className="form-grid">
                <label>
                  Where
                  <select name="channel" defaultValue={p.channel}>
                    {CHANNELS.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Stage
                  <select name="status" defaultValue={p.status === "posted" ? "posted" : p.status}>
                    <option value="idea">Idea</option>
                    <option value="draft">Draft</option>
                    <option value="ready">Ready to post</option>
                    {p.status === "posted" && <option value="posted">Posted</option>}
                  </select>
                </label>
                <label>
                  Day
                  <input type="date" name="date" defaultValue={date} />
                </label>
                <label>
                  Time
                  <input type="time" name="time" defaultValue={time} />
                </label>
              </div>
              <label>
                Caption
                <textarea name="caption" rows={8} defaultValue={p.caption ?? ""} placeholder="Write it here, or ask your PM for a draft in the brand voice." />
              </label>
              <label>
                What the image or video shows
                <textarea name="visual_note" rows={2} defaultValue={p.visual_note ?? ""} placeholder="Close-up of the bottle on linen, morning light" />
              </label>
              <div className="row">
                <SubmitButton pending="Saving…">Save</SubmitButton>
                <AskPmButton prompt={`Please write the caption for the post "${p.title}" (${p.channel}) in our brand voice, with a suggested image, and save it on the post.`} className="btn quiet">
                  Ask your PM to write it
                </AskPmButton>
              </div>
            </form>
          ) : (
            <div className="card stack">
              {p.caption ? <p style={{ whiteSpace: "pre-wrap" }}>{p.caption}</p> : <p className="muted">No caption yet.</p>}
              {p.visual_note && <p className="small muted">Image: {p.visual_note}</p>}
            </div>
          )}

          <section className="card stack" aria-labelledby="media">
            <h3 id="media">Images and video</h3>
            {media.length === 0 && <p className="small muted">None yet.</p>}
            {media.length > 0 && (
              <div className="media-grid">
                {media.map((m) => (
                  <figure key={m.id}>
                    {m.url && m.mime?.startsWith("image/") ? <img src={m.url} alt={m.name} /> : m.url && m.mime?.startsWith("video/") ? <video src={m.url} controls /> : <span className="small">{m.name}</span>}
                    <figcaption className="row" style={{ gap: 6 }}>
                      {m.url && (
                        <a href={m.url} target="_blank" rel="noreferrer" className="small">
                          Download
                        </a>
                      )}
                      {canEdit && (
                        <form action={removePostMedia.bind(null, id, pid, m.id)}>
                          <SubmitButton className="btn quiet" pending="…">
                            Remove
                          </SubmitButton>
                        </form>
                      )}
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
            {canEdit && <MediaUploader ventureId={id} post={pid} />}
          </section>
        </div>

        <aside className="stack" style={{ gap: 22 }}>
          {p.status !== "posted" ? (
            <section className="card wash stack">
              <h3>Ready to post it?</h3>
              <ol className="small steps-list">
                <li>Copy the caption and download the images.</li>
                <li>Post it on {p.channel}.</li>
                <li>Mark it posted here, so it reaches the log.</li>
              </ol>
              {p.caption && <CopyText text={p.caption} label="Copy the caption" />}
              {canEdit && (
                <form action={markPosted.bind(null, id, pid)} className="stack" style={{ gap: 10 }}>
                  <label>
                    Link to the post (optional)
                    <input name="posted_url" type="url" placeholder="https://www.instagram.com/p/…" data-nodraft />
                  </label>
                  <div>
                    <SubmitButton pending="Saving…">Mark as posted</SubmitButton>
                  </div>
                </form>
              )}
            </section>
          ) : (
            <section className="card wash stack">
              <h3>Posted</h3>
              {p.posted_url && (
                <a href={p.posted_url} target="_blank" rel="noreferrer">
                  See it on {p.channel}
                </a>
              )}
              <p className="small muted">
                Add how it did in the <Link href={`/ventures/${id}/marketing#log`}>log</Link>.
              </p>
              {p.caption && <CopyText text={p.caption} label="Copy the caption" />}
            </section>
          )}
          {kit?.voice && (
            <section className="card stack">
              <h3>Brand voice</h3>
              <p className="voice">“{kit.voice}”</p>
              {kit.avoid && <p className="small muted">Avoid: {kit.avoid}</p>}
            </section>
          )}
          {canEdit && (
            <form action={deletePost.bind(null, id, pid)}>
              <SubmitButton className="btn quiet" pending="Removing…">
                Remove this post
              </SubmitButton>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
