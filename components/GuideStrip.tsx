/** Done, now, next and a suggestion: the same guide at the top of every space, so no one is ever lost. */
export type GuideItem = { label: "Done" | "Now" | "Next" | "Suggested"; text: string; action?: React.ReactNode };

export function GuideStrip({ items }: { items: GuideItem[] }) {
  return (
    <section className="guide" aria-label="Where things stand">
      {items.map((g) => (
        <div key={g.label} className={`guide-item ${g.label.toLowerCase()}`}>
          <b>{g.label}</b>
          <span>{g.text}</span>
          {g.action}
        </div>
      ))}
    </section>
  );
}
