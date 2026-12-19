import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Open one of a venture's files (used for pictures attached in the PM chat).
 * The file row and its storage object are both read as the signed-in person, so access rules apply.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ fid: string }> }) {
  const { fid } = await params;
  const supabase = await createClient();
  const { data: f } = await supabase.from("venture_files").select("name,storage_path").eq("id", fid).maybeSingle();
  if (!f?.storage_path) return new NextResponse("Not found", { status: 404 });
  const download = request.nextUrl.searchParams.has("download");
  const { data } = await supabase.storage.from("venture-files").createSignedUrl(f.storage_path, 3600, download ? { download: f.name } : undefined);
  if (!data?.signedUrl) return new NextResponse("Not found", { status: 404 });
  const res = NextResponse.redirect(data.signedUrl, 302);
  res.headers.set("Cache-Control", "private, max-age=1800");
  return res;
}
