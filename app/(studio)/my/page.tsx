import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { isMine } from "@/lib/pathway";

export const metadata = { title: "My list" };

type Row = {
  id: string;
  venture_id: string;
  title: string;
  why: string | null;
  minutes: number | null;
  owner_label: string | null;
  owner_user_id?: string | null;
  done: boolean;
  position: number;
  pathway_modules: { title: string; position: number } | null;
  ventures: { name: string; status: string } | null;
};

const mins = (m: number | null) => (!m ? "" : m < 60 ? `${m} min` : m < 120 ? "about an hour" : `about ${Math.round(m / 60)} hours`);

/** Everything on your plate across every venture you're part of, in plan order. Each opens as its own guide. */
export default async function MyList() {
  const { supabase, profile } = await requireProfile();
  const cols = "id,venture_id,title,why,minutes,owner_label,done,position,pathway_modules(title,position),ventures(name,status)";
  const withOwner = await supabase.from("pathway_steps").select(`${cols},owner_user_id`).eq("done", false).limit(500);
  // Before the step-guides update is run there is no owner_user_id column.
  const data = withOwner.error ? (await supabase.from("pathway_steps").select(cols).eq("done", false).limit(500)).data : withOwner.data;
  const rows = ((data ?? []) as unknown as Row[]).filter((s) => s.ventures && s.ventures.status !== "archived" && isMine(s, profile));
  rows.sort((a, b) => (a.pathway_modules?.position ?? 0) - (b.pathway_modules?.position ?? 0) || a.position - b.position);
  const byVenture = new Map<string, { name: string; steps: Row[] }>();
  for (const s of rows) {
    const v = byVenture.get(s.venture_id) ?? { name: s.ventures!.name, steps: [] };
    v.steps.push(s);
    byVenture.set(s.venture_id, v);
  }
  const first = (profile.full_name ?? profile.email.split("@")[0]).split(" ")[0];

  return (
    <main className="page stack" style={{ gap: 28, maxWidth: 860 }}>
      <section className="stack" style={{ gap: 8 }}>
        <p className="eyebrow">My list</p>
        <h1>{rows.length ? `${first}, here's what's with you` : `Nothing is waiting on you, ${first}`}</h1>
        <p className="lede" style={{ fontSize: 19 }}>
          {rows.length
            ? "Only the steps that need a person. The team is working through everything else. Open any step for its step-by-step guide."
            : "The team is working through the pathways. Steps that need you will appear here."}
        </p>
      </section>
      {[...byVenture.entries()].map(([vid, v]) => (
        <section key={vid} className="card stack" style={{ gap: 10 }}>
          <div className="spread" style={{ alignItems: "baseline" }}>
            <h2 className="h-serif" style={{ margin: 0 }}>
              <Link href={`/ventures/${vid}`}>{v.name}</Link>
            </h2>
            <span className="small muted">{v.steps.length === 1 ? "1 step" : `${v.steps.length} steps`}</span>
          </div>
          <div className="rows">
            {v.steps.map((s) => (
              <Link key={s.id} href={`/ventures/${vid}/steps/${s.id}`}>
                <span>
                  <strong>{s.title}</strong>
                  <span className="sub" style={{ display: "block" }}>
                    {[s.pathway_modules?.title, s.why].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="meta">{mins(s.minutes)}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
