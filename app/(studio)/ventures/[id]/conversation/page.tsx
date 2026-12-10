import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { postMessage } from "@/app/actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { MessageCard, type Msg } from "@/components/Message";
import { SubmitButton } from "@/components/SubmitButton";
import { Uploader } from "@/components/Uploader";

export const maxDuration = 300;

export default async function Conversation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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
  const top = all.filter((m) => !m.parent_id || !ids.has(m.parent_id));

  return (
    <>
      <AutoRefresh active={v.pm_busy} />
      <div className="messages">
        {top.length === 0 && <p className="muted">Start the conversation below. Your Project Manager replies in a minute or two.</p>}
        {top.map((m) => (
          <MessageCard key={m.id} m={m} replies={replies.get(m.id) ?? []} meId={profile.id} ventureId={id} canAnswer={canAnswer} />
        ))}
        {v.pm_busy && (
          <p className="row small muted" style={{ gap: 10 }}>
            <span className="dot live" /> Your Project Manager is working on a reply.
          </p>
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
            <textarea name="body" required rows={3} placeholder="Ask a question, give direction, or share an idea" />
          </label>
          <div>
            <SubmitButton pending="Sending…">Send</SubmitButton>
          </div>
        </form>
      )}
    </>
  );
}
