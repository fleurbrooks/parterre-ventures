"use client";
import { useState } from "react";
import { SubmitButton } from "./SubmitButton";
import { DESIGN_KINDS, IMAGE_SHAPES, type DesignKind } from "@/lib/design";

/** The brief for the Graphic designer: what to make, how, at what size, and from which picture. */
export function DesignForm({
  action,
  imagesOn,
  references,
  artworkCost,
  imageCost,
  start,
}: {
  action: (fd: FormData) => Promise<void>;
  imagesOn: boolean;
  references: { id: string; name: string }[];
  artworkCost: string;
  imageCost: string;
  start?: { kind?: DesignKind; brief?: string; based_on?: string; mode?: "artwork" | "image"; size?: string };
}) {
  const [kind, setKind] = useState<DesignKind>(start?.kind ?? "label");
  const [mode, setMode] = useState<"artwork" | "image">(start?.mode ?? DESIGN_KINDS[start?.kind ?? "label"].mode);
  const [size, setSize] = useState(start?.size ?? DESIGN_KINDS[start?.kind ?? "label"].size ?? "");
  const useMode = mode === "image" && !imagesOn ? "artwork" : mode;

  return (
    <form action={action} className="card stack design-form" data-draft="design-brief">
      {start?.based_on && <input type="hidden" name="based_on" value={start.based_on} />}
      <label>
        What do you need?
        <select
          name="kind"
          data-nodraft
          value={kind}
          onChange={(e) => {
            const k = e.target.value as DesignKind;
            setKind(k);
            setMode(DESIGN_KINDS[k].mode);
            setSize(DESIGN_KINDS[k].size ?? "");
          }}
        >
          {Object.entries(DESIGN_KINDS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <span className="small muted">{DESIGN_KINDS[kind].hint}</span>
      </label>

      <label>
        Tell the designer about it
        <textarea
          name="brief"
          rows={5}
          required
          defaultValue={start?.brief ?? ""}
          placeholder={
            kind === "label"
              ? "e.g. Labels for three 10 mL amber dropper bottles: Original, Bakuchiol and Arnica. Brand name Parterre. Calm, botanical, elevated. Room for ingredients and our address."
              : "What it's for, the words on it, the feel you want, anything to avoid."
          }
        />
      </label>

      <fieldset className="design-modes">
        <legend>How should it be made?</legend>
        <label className="check">
          <input type="radio" name="mode" data-nodraft value="artwork" checked={useMode === "artwork"} onChange={() => setMode("artwork")} />
          <span>
            <b>Print-ready artwork</b>
            <span className="small muted" style={{ display: "block" }}>
              Crisp vector files at the exact size, ready to print or open in Canva. Best for labels, logos and anything with words. {artworkCost}.
            </span>
          </span>
        </label>
        <label className="check">
          <input type="radio" name="mode" data-nodraft value="image" checked={useMode === "image"} disabled={!imagesOn} onChange={() => setMode("image")} />
          <span>
            <b>Pictures and mockups</b>
            <span className="small muted" style={{ display: "block" }}>
              {imagesOn
                ? `Realistic pictures: the product on a shelf, in a hand, or your label on a photo of the real bottle. ${imageCost}.`
                : "Realistic pictures and mockups. Switched on once an OpenAI key is added in the app's settings."}
            </span>
          </span>
        </label>
      </fieldset>

      {useMode === "artwork" ? (
        <label>
          Size
          <input name="size" data-nodraft value={size} onChange={(e) => setSize(e.target.value)} placeholder="e.g. 70 x 30 mm, or square post" />
          <span className="small muted">For labels, measure around the bottle and the height you want; 10 mL bottles usually take about 70 x 30 mm.</span>
        </label>
      ) : (
        <label>
          Shape
          <select name="shape" defaultValue="square">
            {IMAGE_SHAPES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
        <label style={{ flex: "0 0 auto" }}>
          How many options
          <select name="count" defaultValue="3">
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {references.length > 0 && (
          <label style={{ flex: "1 1 220px" }}>
            Start from a picture (optional)
            <select name="reference" defaultValue="">
              <option value="">None</option>
              {references.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div>
        <SubmitButton pending="Sending to the designer…" className="btn">
          {start?.based_on ? "Ask for these changes" : "Ask the designer"}
        </SubmitButton>
      </div>
    </form>
  );
}
