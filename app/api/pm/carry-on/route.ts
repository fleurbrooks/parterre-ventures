import { after, NextResponse } from "next/server";
import { verifyCarryOn } from "@/lib/ai/carry-on";
import { runProjectManager } from "@/lib/ai/pm";

export const maxDuration = 300;

/** The team's next round on its own pathway steps. Only the app can call this (signed request). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { ventureId?: string; round?: number; at?: number; sig?: string };
  const ventureId = String(body.ventureId ?? "");
  const round = Number(body.round);
  if (!/^[0-9a-f-]{36}$/i.test(ventureId) || !(round >= 1 && round <= 2) || !verifyCarryOn(ventureId, round, Number(body.at), String(body.sig ?? ""))) {
    return NextResponse.json({ ok: false }, { status: 403 });
  }
  after(() => runProjectManager(ventureId, { carryOn: round }));
  return NextResponse.json({ ok: true }, { status: 202 });
}
