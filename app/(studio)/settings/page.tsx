import { requireProfile, MODULES, LEVELS, MODULE_LABELS, type Level, type Module } from "@/lib/auth";
import { MODELS, TIER_LABELS, providerAvailable, type Tier } from "@/lib/ai/models";
import { cookies } from "next/headers";
import { disconnectGoogle, inviteCollaborator, removeMember, resendInvite, setPassword, updateMember, updateName, updateStudioSettings } from "@/app/actions";
import { CopyLink } from "@/components/CopyLink";
import { CopyText } from "@/components/CopyText";
import { createInboxKey, revokeInboxKey } from "@/app/inbox-actions";
import { renderMarkdown } from "@/lib/markdown";
import { when } from "@/lib/format";
import { SubmitButton } from "@/components/SubmitButton";
import { driveConfigured, getConnection } from "@/lib/google/drive";

export const metadata = { title: "Settings" };

const LEVEL_LABEL: Record<Level, string> = { none: "No access", view: "View", propose: "Propose", edit: "Edit" };

function PermissionSelects({ current }: { current?: Partial<Record<Module, Level>> }) {
  return (
    <div className="scroll">
      <table className="perm">
        <tbody>
          {MODULES.map((m) => (
            <tr key={m}>
              <th scope="row">{MODULE_LABELS[m]}</th>
              <td>
                <select name={`perm:${m}`} defaultValue={current?.[m] ?? (m === "costs" ? "none" : m === "deliverables" ? "view" : m === "approvals" ? "propose" : "edit")} aria-label={`${MODULE_LABELS[m]} access`}>
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {m === "approvals" && l === "edit" ? "Approve" : LEVEL_LABEL[l]}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DRIVE_MESSAGE: Record<string, string> = {
  connected: "Google Drive is connected. Now choose a folder for each venture on its Files page.",
  disconnected: "Google Drive is disconnected. Google no longer gives the Studio access.",
  cancelled: "Connecting was cancelled. Nothing changed.",
  noscope: "Google didn't give access to Drive. Try again and tick the box that allows Drive access.",
  failed: "That didn't work. Please try connecting again.",
  db: "Google said yes, but the Studio couldn't save it. The database update for Drive may still need to be run.",
  setup: "Google Drive needs its sign-in keys added to the hosting settings first.",
};

const PW_MESSAGE: Record<string, string> = {
  ok: "Password saved. You can now sign in with it.",
  short: "Use at least 8 characters.",
  error: "That password couldn't be saved. Try a longer one.",
};

const INBOX_MESSAGE: Record<string, string> = {
  new: "Here is the new key. Copy it now: it is only shown for the next few minutes. Any earlier key stops working.",
  off: "The key is switched off. Nothing outside the app can post to your Inbox until you make a new one.",
  db: "The key couldn't be saved. The database update for the Inbox may still need to be run.",
};

export default async function Settings({ searchParams }: { searchParams: Promise<{ pw?: string; welcome?: string; drive?: string; inbox?: string }> }) {
  const { supabase, profile } = await requireProfile();
  const { pw, welcome, drive, inbox } = await searchParams;
  const jar = await cookies();
  let invite: { email: string; link: string | null; emailed?: boolean } | null = null;
  try {
    invite = jar.get("invite_result") ? JSON.parse(jar.get("invite_result")!.value) : null;
  } catch {}

  const passwordForm = (
    <form action={setPassword} className="card stack" style={{ maxWidth: 520 }}>
      <h2>{welcome ? "Welcome. Choose a password" : "Your password"}</h2>
      <p className="small muted">So you can sign in any time without waiting for an email.</p>
      <label>
        New password
        <input name="password" type="password" minLength={8} required autoComplete="new-password" />
      </label>
      {pw && PW_MESSAGE[pw] && <p role="status" className="small">{PW_MESSAGE[pw]}</p>}
      <div>
        <SubmitButton>Save password</SubmitButton>
      </div>
    </form>
  );

  const nameForm = (
    <form action={updateName} className="card stack" style={{ maxWidth: 520 }}>
      <h2>Your name</h2>
      <label>
        Shown to others in conversations
        <input name="full_name" defaultValue={profile.full_name ?? ""} />
      </label>
      <div>
        <SubmitButton>Save</SubmitButton>
      </div>
    </form>
  );

  if (!profile.is_owner) {
    return (
      <>
        <h1>Settings</h1>
        {welcome ? passwordForm : null}
        {nameForm}
        {welcome ? null : passwordForm}
      </>
    );
  }

  const [{ data: s }, { data: ventures }, { data: members }, buildRes] = await Promise.all([
    supabase.from("studio_settings").select("*").eq("id", 1).single(),
    supabase.from("ventures").select("id,name,monthly_ai_cap_usd").neq("status", "archived").order("created_at"),
    supabase.from("venture_members").select("venture_id,user_id,permissions,profiles(full_name,email),ventures(name)"),
    supabase.from("studio_posts").select("id,title,body,created_at").eq("kind", "build").order("created_at", { ascending: false }).limit(25),
  ]);
  const builds = buildRes.error ? [] : (buildRes.data ?? []);
  const newInboxKey = inbox === "new" ? (jar.get("inbox_key")?.value ?? null) : null;

  const google = await getConnection();
  const linkedCount = (ventures ?? []).length ? (await supabase.from("ventures").select("id", { count: "exact", head: true }).not("drive_folder_id", "is", null)).count ?? 0 : 0;

  const tierKey: Record<Tier, "model_pm" | "model_specialist" | "model_quick"> = {
    pm: "model_pm",
    specialist: "model_specialist",
    quick: "model_quick",
  };

  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <p className="eyebrow">Settings</p>
        <h1>Studio settings</h1>
      </div>

      <form action={updateStudioSettings} className="card stack">
        <h2>AI models and budgets</h2>
        <p className="muted small">
          Each kind of work goes to the model you choose here. Cheaper models for routine jobs keep costs down.
          {!providerAvailable("openai") && " OpenAI models appear once an OpenAI API key is added to the hosting settings."}
        </p>
        {(Object.keys(TIER_LABELS) as Tier[]).map((t) => (
          <label key={t}>
            {TIER_LABELS[t]}
            <select name={tierKey[t]} defaultValue={s?.[tierKey[t]]}>
              {MODELS.filter((m) => providerAvailable(m.provider)).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}: US${m.input} in / US${m.output} out per million tokens
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Studio monthly AI cap (US$)
          <input name="monthly_ai_cap_usd" type="number" min="1" step="1" defaultValue={s?.monthly_ai_cap_usd} />
        </label>
        {!!ventures?.length && (
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ fontWeight: 600, marginBottom: 8 }}>Monthly AI cap per venture (US$)</legend>
            <div className="grid">
              {ventures.map((v) => (
                <label key={v.id}>
                  {v.name}
                  <input name={`cap:${v.id}`} type="number" min="1" step="1" defaultValue={v.monthly_ai_cap_usd} />
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div>
          <SubmitButton>Save</SubmitButton>
        </div>
      </form>

      <section className="card stack" id="drive">
        <h2>Google Drive</h2>
        <p className="muted small">
          Connect your Google Drive, then choose a Drive folder for each venture on its Files page. That venture&apos;s Project Manager can read, add and edit files
          in its own folder only. It never shares or deletes anything, and Drive keeps every earlier version of a file.
        </p>
        {drive && DRIVE_MESSAGE[drive] && (
          <p role="status" className="small">
            {DRIVE_MESSAGE[drive]}
          </p>
        )}
        {google ? (
          <div className="row" style={{ alignItems: "center", justifyContent: "space-between" }}>
            <p style={{ margin: 0 }}>
              Connected as <strong>{google.email}</strong>
              <span className="small muted"> · {linkedCount === 1 ? "1 venture has a folder" : `${linkedCount} ventures have a folder`}</span>
            </p>
            <form action={disconnectGoogle}>
              <SubmitButton pending="Disconnecting…" className="btn ghost">Disconnect</SubmitButton>
            </form>
          </div>
        ) : driveConfigured() ? (
          <div>
            <a className="btn" href="/api/google/connect">
              Connect Google Drive
            </a>
          </div>
        ) : (
          <p className="small">Google Drive is almost ready: it needs the Google sign-in keys added to the hosting settings first.</p>
        )}
      </section>

      <section className="card stack">
        <h2>Collaborators</h2>
        <p className="muted small">
          Collaborators see only the ventures you add them to, and only the parts you allow. Set Approvals to Approve to let someone approve spending and outside actions in that venture.
        </p>
        {(members ?? []).map((m) => {
          const p = m.profiles as unknown as { full_name: string | null; email: string } | null;
          const v = m.ventures as unknown as { name: string } | null;
          return (
            <details key={`${m.venture_id}:${m.user_id}`} className="card">
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                {p?.full_name ?? p?.email} · {v?.name}
              </summary>
              <form action={updateMember.bind(null, m.venture_id, m.user_id)} className="stack" style={{ marginTop: 12 }}>
                <PermissionSelects current={m.permissions as Partial<Record<Module, Level>>} />
                <div className="row">
                  <SubmitButton>Save access</SubmitButton>
                  <button className="btn ghost" formAction={resendInvite.bind(null, m.venture_id, m.user_id)}>
                    Send a new invitation
                  </button>
                  <button className="btn ghost" formAction={removeMember.bind(null, m.venture_id, m.user_id)}>
                    Remove from venture
                  </button>
                </div>
              </form>
            </details>
          );
        })}

        {invite && (
          <div className="card wash" role="status">
            {invite.link ? (
              <>
                <p className="note" style={{ fontSize: 22 }}>
                  {invite.emailed ? `Invitation emailed to ${invite.email}.` : `Send this join link to ${invite.email}.`}
                </p>
                <p className="small muted">
                  {invite.emailed
                    ? "If it hasn't arrived in a few minutes (check spam), copy this link and send it yourself. It works once, signs them in and asks them to choose a password."
                    : "It works once. When they open it they're signed in and asked to choose a password. Text or email it to them yourself."}
                </p>
                <CopyLink link={invite.link} />
              </>
            ) : null}
          </div>
        )}
        <form action={inviteCollaborator} className="stack">
          <h3>Add someone to a venture</h3>
          <div className="grid">
            <label>
              Email
              <input name="email" type="email" required />
            </label>
            <label>
              Venture
              <select name="venture_id" required>
                {(ventures ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <PermissionSelects />
          <div>
            <SubmitButton pending="Sending invitation…">Invite</SubmitButton>
          </div>
        </form>
      </section>

      <section className="card stack" id="build">
        <h2>Build log</h2>
        <p className="muted small">Changes to the app itself: what was built, and anything waiting on you to switch on. Only you see this.</p>
        {builds.length === 0 ? (
          <p className="small muted">No build notes yet.</p>
        ) : (
          <div className="list">
            {builds.map((b) => (
              <details key={b.id}>
                <summary className="spread" style={{ cursor: "pointer", gap: 12 }}>
                  <span>{b.title}</span>
                  <span className="small muted">{when(b.created_at)}</span>
                </summary>
                {b.body && <div className="prose small" style={{ marginTop: 8 }} dangerouslySetInnerHTML={{ __html: renderMarkdown(b.body) }} />}
              </details>
            ))}
          </div>
        )}
      </section>

      <section className="card stack" id="inbox">
        <h2>Inbox key</h2>
        <p className="muted small">
          Work that happens outside the app (such as the morning update and the venture work sessions in Claude) uses this private key to post updates and
          decisions to your Inbox and to collect your answers. Keep it out of chats and emails; store it only in the place it is needed.
        </p>
        {inbox && INBOX_MESSAGE[inbox] && (
          <p role="status" className="small">
            {INBOX_MESSAGE[inbox]}
          </p>
        )}
        {newInboxKey && (
          <div className="stack" style={{ gap: 8 }}>
            <code style={{ wordBreak: "break-all" }}>{newInboxKey}</code>
            <CopyText text={newInboxKey} label="Copy key" />
          </div>
        )}
        <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="small">{s?.inbox_key_hint ? <>A key ending in <strong>{s.inbox_key_hint}</strong> is active.</> : "No key yet."}</span>
          <form action={createInboxKey}>
            <SubmitButton className="btn ghost">{s?.inbox_key_hint ? "Make a new key" : "Make a key"}</SubmitButton>
          </form>
          {s?.inbox_key_hint && (
            <form action={revokeInboxKey}>
              <SubmitButton className="btn quiet">Switch off</SubmitButton>
            </form>
          )}
        </div>
      </section>

      {nameForm}
      {passwordForm}
    </>
  );
}
