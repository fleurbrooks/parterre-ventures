import { requireOwner } from "@/lib/auth";
import { BriefForm } from "@/components/BriefForm";

export const metadata = { title: "New idea" };
export const maxDuration = 300;

export default async function NewIdea() {
  await requireOwner();
  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <p className="eyebrow">Ideas notebook</p>
        <h1>Add an idea</h1>
        <p className="muted">
          One sentence is enough, or attach a full brief as a PDF, documents or images. Your words are kept as written. A Project Manager names it, writes a
          one-page pitch and sets the first steps.
        </p>
      </div>
      <div className="card" style={{ maxWidth: 720 }}>
        <BriefForm mode="new" />
      </div>
    </>
  );
}
