import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client for the AI team's own writes (messages, tasks, deliverables,
 * proposals, costs). Bypasses row-level security, so only call it after the
 * person's access has been checked with the normal client.
 */
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
