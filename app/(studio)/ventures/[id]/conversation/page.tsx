import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { postMessage } from "@/app/actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { MessageCard, type Msg } from "@/components/Message";
import { SubmitButton } from "@/components/SubmitButton";
import { Uploader } from "@/components/Uploader";
import { DraftText, SentConfirmed } from "@/components/Draft";

export const maxDuration = 300;

export default async function Conversation({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sent?: string; problem?: string }>;
}) {
  const { id } = await params;
  const { sent, problem } = await searchParams;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("id,status,pm_busy").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("conversation", "view")) notFound();
  const canAnswer = access.can("conversation", "edit") && v.status !== "archived";

  const cols = "id,parent_id,author_type,author_id,agent_name,body,blocks,responses,created_at,profiles:author_id(full_name,email)";
  // Discussions on individual steps live on each step's page.
  let { data, error } = await supabase.from("messages").select(cols).eq("venture_id", id).is("task_id", null).order("created_at", { ascending: false }).limit(150);
  if (error) ({ data } = await supabase.from("messages").select(cols).eq("venture_id", id).order("created_at", { ascending: false }).limit(150));
  const all = ((data ?? []) as unknown as Msg[]).reverse();
  const ids = new Set(all.map((m) => m.id));
  const replies = new Map<string, Msg[]>();
  for (const m of all) if (m.parent_id && ids.has(m.parent_id)) replies.set(m.parent_id, [...(replies.get(m.parent_id) ?? []), m]);
  // Just sent and no reply yet: keep checking so the reply appears without a refresh.
  const waiting = !!sent && all.length > 0 && all[all.length - 1].author_type === "user";
  const top = all.filter((m) => !m.parent_id || !ids.has(m.parent_id));

  return (
    <>
      <AutoRefresh active={v.pm_busy || waiting} />
      <div className="messages">
        {top.length === 0 && <p className="muted">Start the conversation below. Your Project Manager replies in a minute or two.</p>}
        {top.map((m) => (
          <MessageCard key={m.id} m={m} replies={replies.get(m.id) ?? []} meId={profile.id} ventureId={id} canAnswer={canAnswer} />
        ))}
        {v.pm_busy && !sent && (
          <p className="row small muted" style={{ gap: 10 }}>
            <span className="dot live" /> Your Project Manager is working on a reply.
          </p>
        )}
        {sent && (
          <div id="sent" className="card sent-note" role="status">
            <SentConfirmed draftKeys={[`msg-${id}`]} />
            <p className="eyebrow">Sent to your Project Manager</p>
            <p>
              {waiting
                ? "It's saved above. The reply will appear right here, usually within a couple of minutes, and any new steps show up on the Journey. You can leave this page; the work carries on."
                : "Your Project Manager has replied above."}
            </p>
          </div>
        )}
        {problem && (
          <div id="sent" className="card problem-note" role="alert">
            <p className="eyebrow">Not sent yet</p>
            <p>That didn't go through, but your text is still in the box below. Press Send again in a moment.</p>
          </div>
        )}
      </div>
      {canAnswer && (
        <div style={{ maxWidth: 780 }} className="no-print">
          <Uploader ventureId={id} compact />
        </div>
      )}
      {canAnswer && (
        <form action={postMessage.bind(null, id)} className="stack no-print" style={{ maxWidth: 780 }}>
          <label>
            Message your Project Manager
            <DraftText draftKey={`msg-${id}`} name="body" required rows={4} placeholder="Ask a question, give direction, or share a brief" />
          </label>
          <div>
            <SubmitButton pending="Sending…">Send</SubmitButton>
          </div>
        </form>
      )}
    </>
  );
}
