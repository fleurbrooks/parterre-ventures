import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { accentFor, firstName } from "@/lib/journey";
import { BrandLockup } from "@/components/BrandLockup";
import { SiteSwitcher } from "@/components/SiteSwitcher";
import { signOut } from "@/app/actions";
import { DraftKeeper } from "@/components/DraftKeeper";
import { hiddenVentureIds } from "@/lib/hidden";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await requireProfile();
  // Row-level security returns only the ventures this person belongs to.
  const [{ data: ventures }, { data: pending }, { data: decisions }, hidden] = await Promise.all([
    supabase.from("ventures").select("id,name,brand_color,pm_busy,status").neq("status", "archived").order("created_at"),
    supabase.from("approvals").select("venture_id").eq("status", "pending"),
    profile.is_owner
      ? supabase.from("studio_posts").select("venture_id").eq("kind", "decision").eq("status", "open")
      : Promise.resolve({ data: [] as { venture_id: string | null }[] }),
    hiddenVentureIds(profile.is_owner),
  ]);
  // Ventures the owner has hidden stay off the menu and out of the Inbox count.
  const shownItems = [...(pending ?? []), ...(decisions ?? [])].filter((p) => !p.venture_id || !hidden.has(p.venture_id));
  const waiting = new Set(shownItems.map((p) => p.venture_id));
  const inboxCount = shownItems.length;
  const sites = (ventures ?? []).map((v) => ({
    id: v.id,
    name: v.name,
    accent: accentFor(v),
    hint: waiting.has(v.id) && profile.is_owner ? "Ready for you" : v.status === "paused" ? "Resting" : "Working",
    hidden: hidden.has(v.id),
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
          {profile.is_owner && (
            <Link href="/inbox" className="pill-btn inbox-link" style={{ marginLeft: "auto" }} aria-label={inboxCount ? `Inbox, ${inboxCount} waiting` : "Inbox"}>
              Inbox
              {inboxCount > 0 && <span className="count-badge">{inboxCount}</span>}
            </Link>
          )}
          <details className="menu" style={profile.is_owner ? undefined : { marginLeft: "auto" }}>
            <summary className="avatar" aria-label="Your account">
              {firstName(profile).slice(0, 1).toUpperCase()}
            </summary>
            <div className="sheet right">
              <p className="small muted" style={{ padding: "8px 12px 4px" }}>{profile.full_name ?? profile.email}</p>
              <Link href="/my">My list</Link>
              {profile.is_owner ? <Link href="/inbox">Inbox</Link> : <Link href="/approvals">Approvals</Link>}
              {profile.is_owner && <Link href="/experts">Your experts</Link>}
              {profile.is_owner && <Link href="/library">Studio library</Link>}
              {profile.is_owner && <Link href="/showing">Choose what shows{hidden.size ? ` (${hidden.size} hidden)` : ""}</Link>}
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
