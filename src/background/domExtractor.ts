export interface DomMetadata {
  url: string
  title?: string
  description?: string
  image?: string
  siteName?: string
  author?: string
  faviconLinks: Array<{ href: string; rel: string; sizes: string }>
  jsonLd: unknown
}

/**
 * Injected into the active page via chrome.scripting.executeScript.
 * MUST be self-contained — no references to anything outside this function.
 * Returns a plain serializable DomMetadata object.
 */
export function extractMetaFromDom(): DomMetadata {
  const get = (sel: string, attr = 'content'): string | undefined =>
    document.querySelector(sel)?.getAttribute(attr) ?? undefined

  // Collect all <link rel=*icon*> with href, rel, sizes for SW-side ranking
  const faviconLinks = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel]'))
    .filter(el => /icon/i.test(el.getAttribute('rel') ?? ''))
    .map(el => ({
      href: el.getAttribute('href') ?? '',
      rel: el.getAttribute('rel') ?? '',
      sizes: el.getAttribute('sizes') ?? '',
    }))

  let jsonLd: unknown = null
  try {
    const s = document.querySelector('script[type="application/ld+json"]')
    if (s?.textContent) jsonLd = JSON.parse(s.textContent)
  } catch { /* ignore malformed JSON-LD */ }

  const canonicalHref = document.querySelector('link[rel="canonical"]')?.getAttribute('href')
  const resolvedCanonical = canonicalHref
    ? (() => { try { return new URL(canonicalHref, location.href).href } catch { return location.href } })()
    : location.href

  return {
    url: resolvedCanonical,
    title: get('meta[property="og:title"]') ?? get('meta[name="twitter:title"]') ?? document.title ?? undefined,
    description: get('meta[property="og:description"]') ?? get('meta[name="twitter:description"]') ?? get('meta[name="description"]'),
    image: get('meta[property="og:image"]') ?? get('meta[name="twitter:image"]'),
    siteName: get('meta[property="og:site_name"]'),
    author: get('meta[name="author"]') ?? get('meta[property="og:article:author"]') ?? get('meta[name="twitter:creator"]'),
    faviconLinks,
    jsonLd,
  }
}
