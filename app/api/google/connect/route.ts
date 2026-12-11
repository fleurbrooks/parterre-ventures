import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { DRIVE_SCOPES, driveConfigured, redirectUri } from "@/lib/google/drive";

/** Start connecting Fleur's Google Drive. Owner only. */
export async function GET() {
  await requireOwner();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://parterreventures.com";
  if (!driveConfigured()) return NextResponse.redirect(new URL("/settings?drive=setup", site));
  const state = randomBytes(24).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: DRIVE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("google_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/google", maxAge: 600 });
  return res;
}
