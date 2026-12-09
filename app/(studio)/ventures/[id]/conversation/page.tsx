import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { ventureAccess } from "@/lib/access";
import { when } from "@/lib/format";
import { postMessage } from "@/app/actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { SubmitButton } from "@/components/SubmitButton";

export const maxDuration = 300;

type Msg = {
  id: string;
  author_type: string;
  author_id: string | null;
  agent_name: string | null;
  body: string;
  created_at: string;
  profiles: { full_name: string | null; email: string } | null;
};

export default async function Conversation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const { data: v } = await supabase.from("ventures").select("id,status,pm_busy").eq("id", id).maybeSingle();
  if (!v) notFound();
  const access = await ventureAccess(supabase, profile, id);
  if (!access.can("conversation", "view")) notFound();

  const { data } = await supabase
    .from("messages")
    .select("id,author_type,author_id,agent_name,body,created_at,profiles:author_id(full_name,email)")
    .eq("venture_id", id)
    .order("created_at", { ascending: false })
    .limit(80);
  const messages = ((data ?? []) as unknown as Msg[]).reverse();

  return (
    <>
      <AutoRefresh active={v.pm_busy} />
      <div className="thread">
        {messages.length === 0 && <p className="muted">Start the conversation below. Your Project Manager replies in a minute or two.</p>}
        {messages.map((m) => {
          const mine = m.author_id === profile.id && m.author_type === "user";
          const who =
            m.author_type === "user"
              ? (m.profiles?.full_name ?? m.profiles?.email ?? "Someone")
              : m.author_type === "system"
                ? "Studio"
                : (m.agent_name ?? "Project Manager");
          return (
            <div key={m.id} className={`msg${mine ? " mine" : ""}${m.author_type === "system" ? " system" : ""}`}>
              <span className="who">
                {mine ? "You" : who} · {when(m.created_at)}
              </span>
              <div className="bubble">{m.body}</div>
            </div>
          );
        })}
        {v.pm_busy && (
          <p className="row small muted" style={{ gap: 10 }}>
            <span className="dot live" /> Your Project Manager is working on a reply.
          </p>
        )}
      </div>
      {access.can("conversation", "edit") && v.status !== "archived" && (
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
