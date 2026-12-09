"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  function fail(message: string) {
    setError(
      message.includes("Signups not allowed")
        ? "This email hasn't been invited yet."
        : message.toLowerCase().includes("rate limit")
          ? "Too many emails sent in the last hour. Sign in with a password instead, or try again later."
          : message.includes("Invalid login")
            ? "That email and password don't match."
            : message,
    );
    setState("error");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const supabase = createClient();
    if (usePassword) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return fail(error.message);
      router.replace("/");
      router.refresh();
      return;
    }
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback`, shouldCreateUser: false },
    });
    if (error) fail(error.message);
    else setState("sent");
  }

  if (state === "sent") return <p role="status">Check your email for a sign-in link to {email}.</p>;

  return (
    <form onSubmit={submit} className="stack">
      <label>
        Email
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {usePassword && (
        <label>
          Password
          <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
      )}
      <button className="btn" disabled={state === "sending"}>
        {state === "sending" ? (usePassword ? "Signing in…" : "Sending…") : usePassword ? "Sign in" : "Send sign-in link"}
      </button>
      <button
        type="button"
        className="btn quiet"
        onClick={() => {
          setUsePassword(!usePassword);
          setState("idle");
        }}
      >
        {usePassword ? "Email me a link instead" : "Use a password instead"}
      </button>
      {state === "error" && (
        <p role="alert" style={{ color: "var(--alert)" }}>
          {error}
        </p>
      )}
    </form>
  );
}
