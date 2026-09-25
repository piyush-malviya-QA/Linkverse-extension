// Signed CDN image URLs carry their own expiry. Once it passes, the CDN
// answers 403 ("URL signature expired") and the saved preview is dead until
// the page is re-scraped for a fresh URL (see background/refreshImage.ts).
//
// Mirror of Linkverse/utils/imageExpiry.ts; keep the two in sync.

const META_CDN_SUFFIXES = ['fbcdn.net', 'cdninstagram.com']

function hostMatches(hostname: string, suffixes: string[]): boolean {
  return suffixes.some((s) => hostname === s || hostname.endsWith('.' + s))
}

function parseUnixSeconds(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null
  const n = parseInt(value, 10)
  // Some CDNs already send milliseconds.
  return n < 1e12 ? n * 1000 : n
}

/** `X-Amz-Date` is ISO basic format: 20260925T120000Z. */
function parseAmzDate(value: string | null): number | null {
  const m = value?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/)
  if (!m) return null
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
}

/**
 * Epoch-ms expiry encoded in a signed image URL, or null when the URL has no
 * recognisable expiry (the common case: a plain, permanent image URL).
 *
 * - Facebook / Instagram CDN: `oe` is the expiry as HEX unix seconds
 *   (oe=6A4AF7D3 → 1783298003 → 2026-07-06).
 * - S3 SigV4 presigned: `X-Amz-Date` + `X-Amz-Expires` (seconds).
 * - CloudFront / GCS / generic: `Expires` (unix seconds).
 */
export function getImageExpiry(url: string | null | undefined): number | null {
  if (!url) return null
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const params = parsed.searchParams
  const host = parsed.hostname.toLowerCase()

  if (hostMatches(host, META_CDN_SUFFIXES)) {
    const oe = params.get('oe')
    if (oe && /^[0-9a-f]+$/i.test(oe)) return parseInt(oe, 16) * 1000
    return null
  }

  const amzDate = parseAmzDate(params.get('X-Amz-Date'))
  const amzExpires = params.get('X-Amz-Expires')
  if (amzDate !== null && amzExpires && /^\d+$/.test(amzExpires)) {
    return amzDate + parseInt(amzExpires, 10) * 1000
  }

  return parseUnixSeconds(params.get('Expires'))
}

/** True when the URL is signed and expires within `withinMs` from `now`
 * (already-expired URLs included). Unsigned URLs are never "expiring". */
export function isImageExpiringSoon(
  url: string | null | undefined,
  withinMs: number,
  now: number = Date.now(),
): boolean {
  const expiry = getImageExpiry(url)
  return expiry !== null && expiry - now <= withinMs
}
