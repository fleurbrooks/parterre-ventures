import { requireOwner } from "@/lib/auth";
import { createVentures } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "New idea" };
export const maxDuration = 300;

export default async function NewIdea() {
  await requireOwner();
  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <p className="eyebrow">Ideas notebook</p>
        <h1>Add an idea</h1>
        <p className="muted">One sentence is enough. Your words are kept as written. A Project Manager names it, writes a one-page pitch and sets the first steps.</p>
      </div>
      <form action={createVentures} className="card stack" style={{ maxWidth: 720 }}>
        <label>
          Your idea
          <textarea name="ideas" required rows={6} placeholder="Non-alcoholic drink drops: a nootropic blend with elevated flavour, a drinking experience without the alcohol" />
        </label>
        <label className="check">
          <input type="checkbox" name="several" />
          These are several ideas, one per line
        </label>
        <SubmitButton pending="Starting the Project Managers…">Start work</SubmitButton>
      </form>
    </>
  );
}
