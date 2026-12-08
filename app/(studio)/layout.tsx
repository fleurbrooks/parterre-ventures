import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { SideShell } from "@/components/SideShell";
import { SideNav } from "@/components/SideNav";
import { signOut } from "@/app/actions";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await requireProfile();
  const [{ data: ventures }, { count: pending }] = await Promise.all([
    supabase.from("ventures").select("id,name,status,pm_busy").neq("status", "archived").order("created_at"),
    supabase.from("approvals").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  const side = (
    <>
      <Link href="/" className="brand">
        <Logo size={30} />
        <span>Parterre</span>
      </Link>
      <div>
        <p className="label">Ventures</p>
        <nav aria-label="Ventures">
          {(ventures ?? []).map((v) => (
            <SideNav key={v.id} href={`/ventures/${v.id}`}>
              <span>{v.name}</span>
              <span className={`dot${v.pm_busy ? " busy" : ""}`} title={v.pm_busy ? "Project Manager working" : v.status} />
            </SideNav>
          ))}
        </nav>
      </div>
      <div>
        <p className="label">Studio</p>
        <nav aria-label="Studio">
          <SideNav href="/">Portfolio</SideNav>
          {profile.is_owner && <SideNav href="/ideas/new">New idea</SideNav>}
          <SideNav href="/approvals">
            <span>Approvals</span>
            {!!pending && <span className="count">{pending}</span>}
          </SideNav>
          {profile.is_owner && <SideNav href="/library">Library</SideNav>}
          <SideNav href="/settings">Settings</SideNav>
        </nav>
      </div>
      <form action={signOut} style={{ marginTop: "auto", padding: "0 12px" }}>
        <p className="small" style={{ opacity: 0.85, marginBottom: 8 }}>{profile.full_name ?? profile.email}</p>
        <button className="btn ghost" style={{ color: "var(--ivory)", borderColor: "rgba(255,255,255,0.35)", width: "100%" }}>
          Sign out
        </button>
      </form>
    </>
  );

  return <SideShell side={side}>{children}</SideShell>;
}
