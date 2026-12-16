"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { POST_STATUS, dayLabel, niceTime, type PostStatus } from "@/lib/marketing";

export type CalPost = { id: string; title: string; channel: string; status: PostStatus; date: string | null; time: string | null; byPm: boolean };

/**
 * A week of posts across every channel. Drag a post to another day (or to Ideas) to move it;
 * tap a post to open it. On a phone the days stack and the date is changed inside the post.
 */
export function PostCalendar({
  ventureId,
  days,
  today,
  posts: initial,
  canEdit,
  move,
}: {
  ventureId: string;
  days: string[];
  today: string;
  posts: CalPost[];
  canEdit: boolean;
  move: (postId: string, date: string | null) => Promise<{ ok: boolean }>;
}) {
  const [posts, setPosts] = useState(initial);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [problem, setProblem] = useState(false);
  const [, start] = useTransition();

  const drop = (date: string | null) => {
    const id = drag;
    setDrag(null);
    setOver(null);
    if (!id) return;
    const before = posts;
    setPosts(posts.map((p) => (p.id === id ? { ...p, date } : p)));
    start(async () => {
      const r = await move(id, date).catch(() => ({ ok: false }));
      if (!r.ok) {
        setPosts(before);
        setProblem(true);
      } else setProblem(false);
    });
  };

  const card = (p: CalPost) => (
    <Link
      key={p.id}
      href={`/ventures/${ventureId}/marketing/posts/${p.id}`}
      className={`post st-${p.status}`}
      draggable={canEdit}
      onDragStart={(e) => {
        setDrag(p.id);
        e.dataTransfer.setData("text/plain", p.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={() => {
        setDrag(null);
        setOver(null);
      }}
    >
      <span className="post-title">{p.title}</span>
      <small>
        {POST_STATUS[p.status]} · {p.channel}
        {p.time ? ` · ${niceTime(p.time)}` : ""}
        {p.byPm && p.status === "idea" ? " · from your PM" : ""}
      </small>
    </Link>
  );

  const zone = (key: string, date: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!drag || !canEdit) return;
      e.preventDefault();
      setOver(key);
    },
    onDragLeave: () => setOver((o) => (o === key ? null : o)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      drop(date);
    },
  });

  const ideas = posts.filter((p) => !p.date);
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="week">
        {days.map((d) => {
          const list = posts.filter((p) => p.date === d).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
          return (
            <div key={d} className={`day${over === d ? " over" : ""}${d === today ? " today" : ""}${d < today ? " past" : ""}`} {...zone(d, d)}>
              <b>
                {dayLabel(d)}
                {d === today && <span className="sr-only"> (today)</span>}
              </b>
              {list.map(card)}
            </div>
          );
        })}
      </div>
      <div className={`day ideas${over === "ideas" ? " over" : ""}`} {...zone("ideas", null)}>
        <b>Ideas, not on a day yet {canEdit && ideas.length > 0 && <span className="muted">· drag one onto a day</span>}</b>
        <div className="ideas-row">
          {ideas.length ? ideas.map(card) : <span className="small muted">None waiting.</span>}
        </div>
      </div>
      {problem && (
        <p className="small" role="status" style={{ color: "var(--alert)" }}>
          That move didn't save. Please try again.
        </p>
      )}
    </div>
  );
}
