"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback`, shouldCreateUser: false },
    });
    if (error) {
      setError(error.message.includes("Signups not allowed") ? "This email hasn't been invited yet." : error.message);
      setState("error");
    } else setState("sent");
  }

  if (state === "sent") return <p role="status">Check your email for a sign-in link to {email}.</p>;

  return (
    <form onSubmit={submit} className="stack">
      <label>
        Email
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <button className="btn" disabled={state === "sending"}>
        {state === "sending" ? "Sending…" : "Send sign-in link"}
      </button>
      {state === "error" && <p role="alert" style={{ color: "#8a4526" }}>{error}</p>}
    </form>
  );
}
