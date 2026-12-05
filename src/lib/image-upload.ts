import 'server-only';
import type { getAdminClient } from '@/lib/supabase/admin';

type AdminClient = NonNullable<ReturnType<typeof getAdminClient>>;

/** Real image type from the file's first bytes (never trust the name or browser type). */
export function sniffImageType(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF' &&
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

/** Public image bucket, created on first use. */
export async function ensurePublicImageBucket(admin: AdminClient, bucket: string, maxBytes: number) {
  const { data } = await admin.storage.getBucket(bucket);
  if (data) return;
  await admin.storage.createBucket(bucket, {
    public: true,
    fileSizeLimit: maxBytes,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
  });
}
