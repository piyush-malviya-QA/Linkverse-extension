import { cleanUrl } from '../utils/urlCleaner'
import { getPlatform } from '../utils/getPlatform'
import { getDomain, matchesDomain } from '../utils/urlUtils'
import { PLATFORMS } from '../utils/platformRegistry'
import { fetchLinkMetadata } from './linkPreview'
import { fetchOEmbed, type OEmbedResult } from './oEmbed'
import type { DomMetadata } from './domExtractor'
import { getImageExpiry } from '../utils/imageExpiry'
import type { LinkPreviewResult } from './linkPreview'

// ── isShortenerUrl inlined to avoid react-native import from ../utils/urlResolver ──
// urlResolver.ts imports browserFetch (a RN native module) at the module level.
// In the extension / Node test environment that would throw. We duplicate the pure
// helper here; the dynamic import of resolveUrl() is still guarded by try/catch.

const SHORTENER_DOMAINS = new Set([
  'bit.ly', 't.co', 'tinyurl.com', 'ow.ly', 'rebrand.ly',
  'short.io', 'buff.ly', 'goo.gl', 'cutt.ly',
  'amzn.in', 'amzn.to', 'a.co',
  'dl.flipkart.com', 'fkrt.co',
  'youtu.be',
  'vm.tiktok.com', 'vt.tiktok.com',
  'instagr.am',
  'fb.me', 'm.me',
  'redd.it',
  'pin.it',
  'wp.me',
])

function isShortenerUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
    return SHORTENER_DOMAINS.has(hostname)
  } catch {
    return false
  }
}

// ── Types ────────────────────────────────────────────────────────────────────

const FALLBACK_TITLE = 'Link'

export interface AnalysisResult {
  cleanedUrl: string
  resolvedUrl: string
  originalUrl: string
  isShortened: boolean
  status: 'ok' | 'dead' | 'unknown'
  isAuthGated: boolean
  errorDetail?: 'auth_gated' | 'bot_blocked' | 'rate_limited' | 'bad_request' | 'connection_failed'
  title: string
  description: string
  author?: string
  image?: string
  imageExpiresAt?: string
  favicon: string
  domain: string
  platform?: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function classifyStatus(httpStatus: number): Pick<AnalysisResult, 'status' | 'isAuthGated' | 'errorDetail'> {
  if (httpStatus === 0) return { status: 'unknown', isAuthGated: false, errorDetail: 'connection_failed' }
  if (httpStatus === 401) return { status: 'unknown', isAuthGated: true, errorDetail: 'auth_gated' }
  if (httpStatus === 403) return { status: 'unknown', isAuthGated: true, errorDetail: 'bot_blocked' }
  if (httpStatus === 429) return { status: 'unknown', isAuthGated: true, errorDetail: 'rate_limited' }
  if (httpStatus === 400) return { status: 'unknown', isAuthGated: false, errorDetail: 'bad_request' }
  if (httpStatus === 404 || httpStatus === 410 || httpStatus >= 500) return { status: 'dead', isAuthGated: false }
  if (httpStatus >= 200 && httpStatus < 400) return { status: 'ok', isAuthGated: false }
  return { status: 'unknown', isAuthGated: false }
}

function pickFavicon(candidates: Array<{ href: string; rel: string; sizes: string }>, domain: string): string {
  const sorted = [...candidates].sort((a, b) => {
    const rankA = /apple-touch-icon-precomposed/i.test(a.rel) ? 5
      : /apple-touch-icon/i.test(a.rel) ? 4 : /mask-icon/i.test(a.rel) ? 3 : 2
    const rankB = /apple-touch-icon-precomposed/i.test(b.rel) ? 5
      : /apple-touch-icon/i.test(b.rel) ? 4 : /mask-icon/i.test(b.rel) ? 3 : 2
    return rankB - rankA
  })
  return sorted[0]?.href || `https://www.google.com/s2/favicons?domain=${domain}&sz=128`
}

export function mergeOEmbedAndMetadata(
  oEmbed: OEmbedResult | null,
  metadata: LinkPreviewResult | null,
): { title: string; description: string; author?: string; image?: string; imageExpiresAt?: string; favicon?: string } {
  let title = FALLBACK_TITLE
  let description = ''
  let author: string | undefined
  let image: string | null = null
  let favicon: string | undefined

  if (oEmbed) {
    title = oEmbed.title || title
    image = oEmbed.thumbnail
    author = oEmbed.author ?? undefined
    description = oEmbed.description ?? ''
  }

  if (metadata) {
    if ((!title || title === FALLBACK_TITLE) && metadata.title) title = metadata.title
    if (!image && metadata.images?.length) image = metadata.images[0]
    if (!description && metadata.description) description = metadata.description
    if (!author && metadata.author) author = metadata.author
    if (metadata.favicons?.length) favicon = metadata.favicons[0]
  }

  const imageExpiryMs = image ? getImageExpiry(image) : null
  return {
    title, description, author, image: image ?? undefined,
    imageExpiresAt: imageExpiryMs ? new Date(imageExpiryMs).toISOString() : undefined,
    favicon,
  }
}

// ── Path A: active tab (DOM already loaded) ──────────────────────────────────

export async function analyzeActiveTab(domMeta: DomMetadata, tabUrl: string): Promise<AnalysisResult> {
  const rawUrl = domMeta.url || tabUrl
  const cleanedUrl = cleanUrl(rawUrl) || rawUrl
  const domain = getDomain(cleanedUrl) || 'unknown'
  const platformInfo = getPlatform(cleanedUrl)
  const favicon = pickFavicon(domMeta.faviconLinks, domain)

  // Optionally enrich with oEmbed for known providers (YouTube, Vimeo, etc.)
  let oEmbed: OEmbedResult | null = null
  const hasOEmbedProvider = PLATFORMS.some(p => p.oEmbedEndpoint && matchesDomain(cleanedUrl, p.domains))
  if (hasOEmbedProvider) {
    try { oEmbed = await fetchOEmbed(cleanedUrl) } catch { /* non-fatal */ }
  }

  let title = domMeta.title || FALLBACK_TITLE
  let description = domMeta.description || ''
  let author = domMeta.author
  let image = domMeta.image

  // oEmbed wins field-by-field
  if (oEmbed) {
    if (oEmbed.title) title = oEmbed.title
    if (oEmbed.thumbnail) image = oEmbed.thumbnail
    if (oEmbed.author) author = oEmbed.author
    if (oEmbed.description) description = oEmbed.description
  }

  const imageExpiryMs = image ? getImageExpiry(image) : null
  return {
    cleanedUrl,
    resolvedUrl: cleanedUrl,
    originalUrl: tabUrl,
    isShortened: false,
    status: 'ok',  // page is loaded in the browser — it's alive
    isAuthGated: false,
    title,
    description,
    author,
    image,
    imageExpiresAt: imageExpiryMs ? new Date(imageExpiryMs).toISOString() : undefined,
    favicon,
    domain,
    platform: platformInfo?.name,
  }
}

// ── Path B: remote URL (page not yet loaded) ─────────────────────────────────

export async function analyzeRemoteUrl(rawUrl: string): Promise<AnalysisResult> {
  // Guard: only attempt network fetch for http/https URLs.
  // chrome://, about:, file://, etc. will cause fetch() to throw a console
  // error (even when caught) and can never return useful metadata.
  try {
    const { protocol } = new URL(rawUrl)
    if (protocol !== 'http:' && protocol !== 'https:') {
      const domain = getDomain(rawUrl) || 'unknown'
      return {
        cleanedUrl: rawUrl,
        resolvedUrl: rawUrl,
        originalUrl: rawUrl,
        isShortened: false,
        status: 'unknown',
        isAuthGated: false,
        title: FALLBACK_TITLE,
        description: '',
        favicon: `https://www.google.com/s2/favicons?domain=${domain}&sz=128`,
        domain,
      }
    }
  } catch { /* unparseable URL — fall through; pipeline will handle it gracefully */ }

  const cleanedUrl = cleanUrl(rawUrl) || rawUrl
  const isShortened = isShortenerUrl(cleanedUrl)

  // Resolve shortener to canonical URL before oEmbed/metadata fetch
  let canonicalUrl = cleanedUrl
  if (isShortened) {
    try {
      const { resolveUrl } = await import('../utils/urlResolver')
      const resolved = await resolveUrl(cleanedUrl)
      canonicalUrl = cleanUrl(resolved.resolvedUrl) || cleanedUrl
    } catch { /* use cleanedUrl — resolveUrl uses RN native modules not available here */ }
  }

  const hasOEmbedProvider = PLATFORMS.some(p => p.oEmbedEndpoint && matchesDomain(canonicalUrl, p.domains))

  const [metaSettled, oEmbedSettled] = await Promise.allSettled([
    fetchLinkMetadata(canonicalUrl),
    hasOEmbedProvider ? fetchOEmbed(canonicalUrl) : Promise.resolve(null),
  ])

  const metadata = metaSettled.status === 'fulfilled' ? metaSettled.value : null
  const oEmbed = oEmbedSettled.status === 'fulfilled' ? oEmbedSettled.value : null

  const resolvedUrl = cleanUrl(metadata?.resolvedUrl || canonicalUrl)
  const httpStatus = metadata?.httpStatus ?? 0
  const { status, isAuthGated, errorDetail } = classifyStatus(httpStatus)

  const { title, description, author, image, imageExpiresAt, favicon: faviconFromMeta } =
    mergeOEmbedAndMetadata(oEmbed, metadata)

  const domain = getDomain(resolvedUrl) || getDomain(cleanedUrl) || 'unknown'
  const platformInfo = getPlatform(resolvedUrl)
  const favicon = faviconFromMeta || `https://www.google.com/s2/favicons?domain=${domain}&sz=128`

  return {
    cleanedUrl,
    resolvedUrl,
    originalUrl: rawUrl,
    isShortened,
    status,
    isAuthGated,
    errorDetail,
    title,
    description,
    author,
    image,
    imageExpiresAt,
    favicon,
    domain,
    platform: platformInfo?.name,
  }
}
