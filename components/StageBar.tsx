import { STAGES, stageIndex } from "@/lib/journey";

export function StageBar({ stage, mini = false }: { stage: string | null; mini?: boolean }) {
  const now = stageIndex(stage);
  return (
    <ol className={`stages${mini ? " mini" : ""}`} style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label={`Journey: ${STAGES[now].label}, step ${now + 1} of ${STAGES.length}`}>
      {STAGES.map((s, i) => (
        <li key={s.key} className={`stage${i < now ? " done" : i === now ? " now" : ""}`} aria-current={i === now ? "step" : undefined}>
          {s.label}
        </li>
      ))}
    </ol>
  );
}
