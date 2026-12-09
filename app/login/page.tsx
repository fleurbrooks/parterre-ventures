import { Logo } from "@/components/Logo";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

const PROBLEMS: Record<string, string> = {
  setup: "You're signed in, but the database setup hasn't run. Run setup.sql in Supabase's SQL editor, then sign in again.",
  profile: "You're signed in, but your profile couldn't be created. Check the Supabase keys in Vercel, then sign in again.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  const { problem } = await searchParams;
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 20 }}>
      <div className="card" style={{ width: "100%", maxWidth: 420, gap: 18, padding: 28 }}>
        <div className="row">
          <Logo size={40} light={false} />
          <div>
            <h1 style={{ fontSize: 30 }}>Parterre</h1>
            <p className="eyebrow">Ventures</p>
          </div>
        </div>
        <p className="muted">Sign in with your email. We&apos;ll send you a link; open it on this device.</p>
        {problem && PROBLEMS[problem] && (
          <p role="alert" style={{ color: "#8a4526" }}>
            {PROBLEMS[problem]}
          </p>
        )}
        <LoginForm />
      </div>
    </main>
  );
}
