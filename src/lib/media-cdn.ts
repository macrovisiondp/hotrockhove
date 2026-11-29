/**
 * Serve Neon Object Storage files through Vercel's CDN.
 *
 * Neon counts every byte read from the bucket against the project's network
 * transfer allowance (5 GB/month on the Free plan, shared with Postgres). The
 * home page alone loads ~17 MB of photos and video straight from the bucket,
 * so roughly a thousand visits used the whole allowance in November 2026 and
 * Neon suspended the project.
 *
 * vercel.json rewrites /media-cdn/* to the bucket and tells Vercel to honour the
 * files' "public, max-age=31536000, immutable" header, so each file leaves Neon
 * about once per CDN region instead of once per visitor. Stored URLs are left
 * untouched; they are mapped here, at render time, only on Vercel (local
 * development has no vercel.json rewrites).
 */

/** Must match the rewrite destination in vercel.json (checked by tests/unit/media-cdn.test.ts). */
export const NEON_STORAGE_ORIGIN = "https://br-sweet-shape-b4lb4gsa.storage.c-6.us-east-2.aws.neon.tech";
export const MEDIA_CDN_PATH = "/media-cdn";

export function viaCdn(url: string, enabled?: boolean): string;
export function viaCdn(url: string | null, enabled?: boolean): string | null;
export function viaCdn(url: string | null, enabled = process.env.VERCEL === "1"): string | null {
  if (!url || !enabled) return url;
  return url.startsWith(`${NEON_STORAGE_ORIGIN}/`) ? MEDIA_CDN_PATH + url.slice(NEON_STORAGE_ORIGIN.length) : url;
}
