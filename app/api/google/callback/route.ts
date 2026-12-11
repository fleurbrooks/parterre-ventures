import { NextResponse, type NextRequest } from "next/server";
import { requireOwner } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DRIVE_SCOPES, forgetToken, redirectUri, seal } from "@/lib/google/drive";

/** Google sends Fleur back here after she allows access. Store the token, encrypted. */
export async function GET(request: NextRequest) {
  await requireOwner();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://parterreventures.com";
  const back = (result: string) => {
    const res = NextResponse.redirect(new URL(`/settings?drive=${result}#drive`, site));
    res.cookies.delete({ name: "google_oauth_state", path: "/api/google" });
    return res;
  };
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.get("error")) return back("cancelled");
  if (!code || !state || state !== request.cookies.get("google_oauth_state")?.value) return back("failed");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) {
    console.error("Google token exchange failed", tokenRes.status, await tokenRes.text().catch(() => ""));
    return back("failed");
  }
  const tok = (await tokenRes.json()) as { access_token: string; refresh_token?: string; scope?: string };
  if (!tok.refresh_token) return back("failed");
  // Drive access is the point; if the box for it was left unticked, say so.
  if (!String(tok.scope ?? "").includes(DRIVE_SCOPES[2])) return back("noscope");

  const who = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${tok.access_token}` } });
  const email = who.ok ? String(((await who.json()) as { email?: string }).email ?? "") : "";

  const admin = createAdminClient();
  const { error } = await admin
    .from("google_connection")
    .upsert({ id: 1, email: email || "Google account", refresh_token_enc: seal(tok.refresh_token), scope: tok.scope ?? null, connected_at: new Date().toISOString() });
  if (error) {
    console.error("Saving Google connection failed", error.message);
    return back("db");
  }
  forgetToken();
  return back("connected");
}
