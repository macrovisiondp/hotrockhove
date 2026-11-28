import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MEDIA_CDN_PATH, NEON_STORAGE_ORIGIN, viaCdn } from "../../src/lib/media-cdn";

const file = `${NEON_STORAGE_ORIGIN}/hotrockhove/site/2026/10/steak-sizzling-hero-0b3f75d8.mp4`;

test("Neon storage URLs are served through the Vercel CDN path on Vercel", () => {
  assert.equal(viaCdn(file, true), "/media-cdn/hotrockhove/site/2026/10/steak-sizzling-hero-0b3f75d8.mp4");
});

test("other URLs, empty values and local development are left alone", () => {
  assert.equal(viaCdn(file, false), file);
  assert.equal(viaCdn("https://res.cloudinary.com/x/image/upload/a.jpg", true), "https://res.cloudinary.com/x/image/upload/a.jpg");
  assert.equal(viaCdn("/media/2026/a.jpg", true), "/media/2026/a.jpg");
  assert.equal(viaCdn(`${NEON_STORAGE_ORIGIN}.evil.example/a.jpg`, true), `${NEON_STORAGE_ORIGIN}.evil.example/a.jpg`);
  assert.equal(viaCdn(null, true), null);
  assert.equal(viaCdn("", true), "");
});

test("vercel.json rewrites the CDN path to the same Neon origin, with caching on", () => {
  const cfg = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
  const rewrite = cfg.rewrites.find((r: { source: string }) => r.source === `${MEDIA_CDN_PATH}/:path*`);
  assert.equal(rewrite?.destination, `${NEON_STORAGE_ORIGIN}/:path*`);
  const header = cfg.headers.find((h: { source: string }) => h.source === `${MEDIA_CDN_PATH}/:path*`);
  assert.deepEqual(header?.headers, [{ key: "x-vercel-enable-rewrite-caching", value: "1" }]);
});
