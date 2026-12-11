"use client";
import { createClient } from "@/lib/supabase/client";
import { uploadSlots, type UploadedFile } from "@/app/actions";

/** Upload files to a venture's storage through one-time links from the server. Throws with a readable reason. */
export async function uploadToVenture(ventureId: string, files: File[], onProgress?: (i: number, f: File) => void): Promise<UploadedFile[]> {
  const res = await uploadSlots(ventureId, files.map((f) => ({ name: f.name, size: f.size })));
  if (!res.ok) throw new Error(res.message);
  const supabase = createClient();
  const done: UploadedFile[] = [];
  for (const [i, f] of files.entries()) {
    onProgress?.(i, f);
    const slot = res.slots[i];
    const { error } = await supabase.storage.from("venture-files").uploadToSignedUrl(slot.path, slot.token, f, { contentType: f.type || undefined });
    if (error) throw new Error(`${f.name} didn't upload: ${error.message}`);
    done.push({ path: slot.path, name: f.name, mime: f.type, size: f.size });
  }
  return done;
}
