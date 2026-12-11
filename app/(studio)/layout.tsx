import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { accentFor, firstName } from "@/lib/journey";
import { BrandLockup } from "@/components/BrandLockup";
import { SiteSwitcher } from "@/components/SiteSwitcher";
import { signOut } from "@/app/actions";
import { DraftKeeper } from "@/components/DraftKeeper";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await requireProfile();
  // Row-level security returns only the ventures this person belongs to.
  const [{ data: ventures }, { data: pending }] = await Promise.all([
    supabase.from("ventures").select("id,name,brand_color,pm_busy,status").neq("status", "archived").order("created_at"),
    supabase.from("approvals").select("venture_id").eq("status", "pending"),
  ]);
  const waiting = new Set((pending ?? []).map((p) => p.venture_id));
  const sites = (ventures ?? []).map((v) => ({
    id: v.id,
    name: v.name,
    accent: accentFor(v),
    hint: waiting.has(v.id) && profile.is_owner ? "Ready for you" : v.status === "paused" ? "Resting" : "Working",
  }));
  const studioLabel = profile.is_owner ? "The Studio" : sites.length > 1 ? "All your projects" : null;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" aria-label="Parterre Ventures, The Studio: home" style={{ textDecoration: "none" }}>
            <BrandLockup size={28} />
          </Link>
          <SiteSwitcher sites={sites} studioLabel={studioLabel} />
          <details className="menu" style={{ marginLeft: "auto" }}>
            <summary className="avatar" aria-label="Your account">
              {firstName(profile).slice(0, 1).toUpperCase()}
            </summary>
            <div className="sheet right">
              <p className="small muted" style={{ padding: "8px 12px 4px" }}>{profile.full_name ?? profile.email}</p>
              <Link href="/approvals">Approvals</Link>
              {profile.is_owner && <Link href="/experts">Your experts</Link>}
              {profile.is_owner && <Link href="/library">Studio library</Link>}
              <Link href="/settings">Settings</Link>
              <hr />
              <form action={signOut}>
                <button>Sign out</button>
              </form>
            </div>
          </details>
        </div>
      </header>
      <main className="page">{children}</main>
      <DraftKeeper />
    </>
  );
}
