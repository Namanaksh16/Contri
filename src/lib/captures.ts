import "server-only";
import fs from "node:fs";
import path from "node:path";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import type { QuickCaptureRecord } from "@/types";

export const CAPTURE_BUCKET = "quick-captures";
const LOCAL_CAPTURE_DIR = path.join(process.cwd(), "data", "quick-captures");

let bucketEnsured = false;

async function ensureBucket(): Promise<void> {
  if (bucketEnsured) return;
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const admin = createSupabaseAdminClient();
  const { data: buckets } = await admin.storage.listBuckets();
  if (!buckets?.some((b) => b.name === CAPTURE_BUCKET)) {
    await admin.storage.createBucket(CAPTURE_BUCKET, {
      public: false,
      fileSizeLimit: 350 * 1024,
      allowedMimeTypes: ["image/jpeg", "image/webp", "image/png"],
    });
  }
  bucketEnsured = true;
}

export async function uploadCaptureFile(storagePath: string, buffer: Buffer, contentType: string): Promise<void> {
  if (isSupabaseEnabled()) {
    await ensureBucket();
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();
    const { error } = await admin.storage.from(CAPTURE_BUCKET).upload(storagePath, buffer, {
      contentType,
      upsert: false,
    });
    if (error) throw new Error(`Failed to upload capture: ${error.message}`);
    return;
  }

  const fullPath = path.join(LOCAL_CAPTURE_DIR, storagePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, buffer);
}

export async function getSignedCaptureUrl(tripId: string, captureId: string, storagePath: string): Promise<string> {
  if (isSupabaseEnabled()) {
    await ensureBucket();
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.storage.from(CAPTURE_BUCKET).createSignedUrl(storagePath, 60);
    if (error || !data?.signedUrl) {
      throw new Error(error?.message ?? "Could not generate capture link.");
    }
    return data.signedUrl;
  }

  return `/api/trips/${tripId}/captures/${captureId}/view`;
}

export function readLocalCaptureFile(storagePath: string): Buffer | null {
  const fullPath = path.join(LOCAL_CAPTURE_DIR, storagePath);
  try {
    return fs.readFileSync(fullPath);
  } catch {
    return null;
  }
}

export async function deleteCaptureFile(storagePath: string): Promise<void> {
  if (isSupabaseEnabled()) {
    try {
      const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdminClient();
      await admin.storage.from(CAPTURE_BUCKET).remove([storagePath]);
    } catch {
      /* ignore missing file */
    }
    return;
  }

  try {
    fs.unlinkSync(path.join(LOCAL_CAPTURE_DIR, storagePath));
  } catch {
    /* ignore */
  }
}

export function isCaptureExpired(c: QuickCaptureRecord, nowMs: number = Date.now()): boolean {
  return Date.parse(c.expiresAt) <= nowMs;
}
