import { fetchLinkMetadata, type LinkPreviewResult } from './linkPreview'
import { fetchOEmbed, type OEmbedResult } from './oEmbed'
import { mergeOEmbedAndMetadata } from './analyze'
import { getImageExpiry } from '../utils/imageExpiry'
import { listLinks, patchLink } from './db'

// Signed CDN preview images (Instagram/Facebook fbcdn, S3, CloudFront) expire;
// once they do the CDN answers 403 forever. These helpers re-scrape the page
// for its current image and patch it onto the link. patchLink bumps updatedAt,
// so the fresh URL syncs to the mobile app like any other edit.
// Mobile counterpart: Linkverse/utils/refreshLinkImage.ts.

/** Don't re-scrape the same link more than once per window. A deleted or
 * login-walled post keeps failing, and each attempt costs 1–2 requests. */
const COOLDOWN_MS = 6 * 60 * 60 * 1000
const MAX_CONCURRENT = 3
/** Refresh ahead of expiry so the library never gets to show the broken state. */
const EXPIRY_HORIZON_MS = 48 * 60 * 60 * 1000

// Service-worker memory: resets when the worker is torn down, which only
// means a link may be retried a little sooner than the cooldown.
const attemptedAt = new Map<string, number>()
const inFlight = new Map<string, Promise<string | null>>()

export interface RefreshDeps {
  fetchMetadata?: (url: string) => Promise<LinkPreviewResult | null>
  fetchOEmbedFn?: (url: string) => Promise<OEmbedResult | null>
  hasHostAccess?: () => Promise<boolean>
}

/** Arbitrary-page fetches from the worker need the optional <all_urls> grant
 * (Settings). Without it the fetch would just fail on CORS, so don't try. */
async function hasHostAccess(): Promise<boolean> {
  try {
    return await chrome.permissions.contains({ origins: ['<all_urls>'] })
  } catch {
    return false
  }
}

function isUsableImage(url: string | undefined): url is string {
  if (!url || !/^https?:\/\//i.test(url)) return false
  const expiry = getImageExpiry(url)
  return expiry === null || expiry > Date.now()
}

async function doRefresh(
  link: { id: string; url: string; image?: string },
  deps: RefreshDeps,
): Promise<string | null> {
  if (!(await (deps.hasHostAccess ?? hasHostAccess)())) return null

  const [metadata, oEmbed] = await Promise.all([
    (deps.fetchMetadata ?? ((u) => fetchLinkMetadata(u, { bypassCache: true })))(link.url).catch(() => null),
    (deps.fetchOEmbedFn ?? ((u) => fetchOEmbed(u, { bypassCache: true })))(link.url).catch(() => null),
  ])
  // A 4xx/5xx page (login wall, bot block, deleted post) has no trustworthy
  // og:image; keep what we have rather than overwrite it with a stub's image.
  const usableMetadata = metadata && metadata.httpStatus >= 200 && metadata.httpStatus < 400 ? metadata : null

  const { image, imageExpiresAt } = mergeOEmbedAndMetadata(oEmbed, usableMetadata)
  if (!isUsableImage(image)) return null
  if (image !== link.image) {
    // Store the new URL's own expiry alongside it (LinkPatch clears a field
    // with null, not undefined — see applyPatch in db.ts) so the next check
    // reads a column instead of re-parsing the URL, and so this patch,
    // synced whole, updates the expiry on every other device too.
    await patchLink(link.id, { image, imageExpiresAt: imageExpiresAt ?? null })
  }
  return image
}

/** Clears the cooldown/in-flight state. Tests only. */
export function _resetRefreshState(): void {
  attemptedAt.clear()
  inFlight.clear()
}

/**
 * Re-scrape a link's page for a fresh preview image and persist it.
 * Resolves to the new image URL, or null when nothing usable came back, host
 * access isn't granted, or this link was already tried within the cooldown.
 * Concurrent calls for the same link share one fetch.
 */
export function refreshLinkImage(
  link: { id: string; url: string; image?: string },
  deps: RefreshDeps = {},
): Promise<string | null> {
  const existing = inFlight.get(link.id)
  if (existing) return existing
  const last = attemptedAt.get(link.id)
  if (last && Date.now() - last < COOLDOWN_MS) return Promise.resolve(null)
  attemptedAt.set(link.id, Date.now())

  const promise = doRefresh(link, deps).catch(() => null)
  inFlight.set(link.id, promise)
  promise.finally(() => inFlight.delete(link.id))
  return promise
}

/**
 * Refresh every saved preview whose signed URL has expired or will within
 * 48h, soonest-expiring first, up to `limit` links. Run from the
 * `lv-image-refresh` alarm.
 */
export async function refreshExpiringImages(limit = 20, deps: RefreshDeps = {}): Promise<number> {
  const now = Date.now()
  // Prefer the stored column (set at save/refresh time); a link saved before
  // it existed has it unset, so fall back to parsing the URL directly — it
  // gets a stored value from here on, once refreshed.
  const expiryOf = (l: { image?: string; imageExpiresAt?: string }) =>
    (l.imageExpiresAt ? Date.parse(l.imageExpiresAt) : null) ?? (l.image ? getImageExpiry(l.image) : null)
  const due = (await listLinks())
    .filter((l): l is typeof l & { image: string } => !!l.image)
    .map((l) => ({ l, expiry: expiryOf(l) }))
    .filter((x): x is { l: typeof x.l; expiry: number } => x.expiry !== null && x.expiry - now <= EXPIRY_HORIZON_MS)
    .sort((a, b) => a.expiry - b.expiry)
    .slice(0, limit)
    .map((x) => x.l)

  let refreshed = 0
  let next = 0
  const worker = async () => {
    while (next < due.length) {
      const link = due[next++]
      const image = await refreshLinkImage(link, deps)
      if (image && image !== link.image) refreshed++
    }
  }
  await Promise.all(Array.from({ length: MAX_CONCURRENT }, worker))
  return refreshed
}
