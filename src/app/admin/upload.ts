"use client";

import { createClient } from "@/lib/supabase/client";

/** Upload straight to the `marketing` bucket (RLS: super admins only) and return the object path. */
export async function uploadMarketingFile(file: File, folder: string): Promise<string> {
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "bin";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await createClient().storage.from("marketing").upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

/** Read an image's size and make a tiny blurred data URL for next/image's placeholder. */
export async function imageMeta(file: File): Promise<{ width: number; height: number; blurDataUrl: string }> {
  const bitmap = await createImageBitmap(file);
  const w = 16;
  const h = Math.max(1, Math.round((bitmap.height / bitmap.width) * w));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  const result = { width: bitmap.width, height: bitmap.height, blurDataUrl: canvas.toDataURL("image/jpeg", 0.6) };
  bitmap.close();
  return result;
}
