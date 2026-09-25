import { TTLCache } from '../utils/cache'
import { fetchWithTimeout } from '../utils/fetchUtils'
import { matchesDomain } from '../utils/urlUtils'
import { PLATFORMS } from '../utils/platformRegistry'

export interface OEmbedResult {
  title: string
  thumbnail: string | null
  author: string | null
  description: string | null
  provider: string
}

const cache = new TTLCache<OEmbedResult>(3_600_000, 300)
const inFlight = new Map<string, Promise<OEmbedResult | null>>()

async function _fetchOEmbed(
  url: string,
  platform: NonNullable<ReturnType<typeof PLATFORMS.find>>
): Promise<OEmbedResult | null> {
  const endpointUrl = platform.oEmbedEndpoint!(url)
  try {
    const response = await fetchWithTimeout(endpointUrl, 15_000)
    if (!response.ok) return null

    const data = (await response.json()) as Record<string, unknown>
    const result: OEmbedResult = {
      title: typeof data.title === 'string' ? data.title : '',
      thumbnail: typeof data.thumbnail_url === 'string' ? data.thumbnail_url : null,
      author: typeof data.author_name === 'string' ? data.author_name : null,
      description: typeof data.description === 'string' ? data.description : null,
      provider: platform.name,
    }

    // Empty shell (e.g. Instagram without Graph token) — treat as no oEmbed
    if (!result.title && !result.thumbnail && !result.author) return null

    cache.set(url, result)
    return result
  } catch {
    return null
  }
}

export function fetchOEmbed(url: string, opts: { bypassCache?: boolean } = {}): Promise<OEmbedResult | null> {
  const cached = opts.bypassCache ? undefined : cache.get(url)
  if (cached) return Promise.resolve(cached)

  const existing = inFlight.get(url)
  if (existing) return existing

  const platform = PLATFORMS.find(p => p.oEmbedEndpoint && matchesDomain(url, p.domains))
  if (!platform?.oEmbedEndpoint) return Promise.resolve(null)

  const promise = _fetchOEmbed(url, platform)
  inFlight.set(url, promise)
  promise.finally(() => inFlight.delete(url))
  return promise
}
