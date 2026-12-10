# Parterre Ventures

Fleur's venture studio: one place where every business idea gets its own AI Project Manager, specialists, tasks, deliverables and an approvals queue. Fleur owns the Studio and approves every cost or outside action; collaborators see only the ventures and modules she allows.

## What's in v1

- Sign in by email link (Fleur as owner; collaborators by invitation).
- Portfolio of all ventures with "what matters now", approvals waiting, and AI spend against caps.
- Add ideas one at a time or several at once (one per line). Each gets a name, a one-page pitch, first tasks and a headline.
- Per-venture conversation with the Project Manager, who can consult seven AI specialists (research, finance, product and suppliers, brand, marketing, operations and risk, challenger).
- Approvals queue: the Project Manager and collaborators propose; only Fleur approves, declines or asks a question.
- Tasks, deliverables (print or save as PDF), activity log.
- Model switchboard: Claude or OpenAI models per kind of work, with cost recorded on every call and monthly caps per venture and for the Studio. Work pauses when a cap is reached.
- Studio library: de-identified lessons suggested by Project Managers, added only when Fleur approves.
- Collaborator access per venture and per module (none, view, propose, edit), enforced by the database.
- Installs on phones and computers as an app (progressive web app).

## Stack

Next.js (App Router) on Vercel · Supabase (Postgres, auth, row-level security) in the Sydney region · Anthropic SDK and OpenAI SDK behind `lib/ai/llm.ts`.

## Setup

1. **Supabase**: create a project in the Sydney region. In the SQL editor, run `supabase/migrations/0001_init.sql` after replacing `OWNER_EMAIL_HERE` with Fleur's email, then `0002_delegated_approvals.sql`, `0003_journey.sql`, `0004_api_grants.sql`, `0005_threads_and_checklists.sql`, `0006_files.sql`, `0007_task_discussions.sql`, `0008_guided_home.sql` and `0009_google_drive.sql` in order. Under Authentication, set the Site URL to the app address and add `<site>/auth/callback` to the redirect URLs. Invite Fleur's email under Authentication › Users.
2. **Vercel**: import this repository, add the variables from `.env.example`, and deploy. Add the domain `parterreventures.com` under Domains and follow the DNS instructions at VentraIP.
3. **AI keys**: `ANTHROPIC_API_KEY` from the Anthropic Console (set a monthly spend limit there too). `OPENAI_API_KEY` is optional.
4. **Google Drive (optional)**: in Google Cloud, enable the Google Drive API, set up the OAuth consent screen (External, then *Publish app* so access doesn't lapse after 7 days), and create an OAuth client of type *Web application* with the redirect URI `https://parterreventures.com/api/google/callback`. Put its ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, redeploy, then press *Connect Google Drive* in Settings and choose a folder on each venture's Files page. The app asks Google for full Drive access (so the Project Manager can edit files already there) and enforces each venture's folder itself before every read or write; it never shares or deletes.

## Notes

- AI work runs after the page responds (`after()`), within the function's time limit (300 s). Long specialist chains may need a job runner later.
- Claude calls opt into server-side refusal fallbacks (`fallbacks: "default"`), so a safety decline is retried on a suitable model automatically.
- Prices for cost tracking live in `lib/ai/models.ts`; update them when providers change prices.
