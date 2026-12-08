import { Logo } from "@/components/Logo";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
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
        <LoginForm />
      </div>
    </main>
  );
}
