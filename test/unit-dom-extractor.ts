import { JSDOM } from 'jsdom'
import { test, assert, summary } from './helpers'
import { extractMetaFromDom } from '../src/background/domExtractor'

/** Runs the injectable function inside a jsdom environment. */
function runInDom(html: string, url = 'https://example.com/article') {
  // runScripts: 'dangerously' is required for dom.window.eval to have access to
  // document, location, etc. — matching how chrome.scripting.executeScript works.
  const dom = new JSDOM(html, { url, runScripts: 'dangerously' })
  // tsx/esbuild may wrap arrow functions with __name() for function-name inference.
  // Define it as a passthrough so the serialized function evaluates correctly in jsdom.
  dom.window.eval('var __name = function(fn) { return fn; }')
  return dom.window.eval(`(${extractMetaFromDom.toString()})()`) as ReturnType<typeof extractMetaFromDom>
}

const OG_PAGE = `<html><head>
  <meta property="og:title" content="OG Title" />
  <meta property="og:description" content="OG desc" />
  <meta property="og:image" content="https://example.com/img.jpg" />
  <link rel="canonical" href="https://example.com/canonical" />
  <link rel="icon" sizes="32x32" href="/favicon-32.png" />
</head><body></body></html>`

const TWITTER_PAGE = `<html><head>
  <meta name="twitter:title" content="Twitter Title" />
  <meta name="twitter:description" content="Twitter desc" />
  <meta name="twitter:image" content="https://cdn.example.com/tw.jpg" />
  <meta name="twitter:creator" content="@handle" />
</head><body></body></html>`

const JSONLD_PAGE = `<html><head>
  <title>Plain Title</title>
  <script type="application/ld+json">
    {"@type":"Article","headline":"LD Title","author":{"name":"Alice"}}
  </script>
</head><body></body></html>`

export async function runDomExtractorTests() {
  await test('extracts og:title', () => {
    const result = runInDom(OG_PAGE)
    assert.strictEqual(result.title, 'OG Title')
  })

  await test('extracts og:description', () => {
    const result = runInDom(OG_PAGE)
    assert.strictEqual(result.description, 'OG desc')
  })

  await test('extracts og:image', () => {
    const result = runInDom(OG_PAGE)
    assert.strictEqual(result.image, 'https://example.com/img.jpg')
  })

  await test('uses canonical URL when present', () => {
    const result = runInDom(OG_PAGE)
    assert.strictEqual(result.url, 'https://example.com/canonical')
  })

  await test('falls back to location.href when no canonical', () => {
    const result = runInDom(TWITTER_PAGE)
    assert.strictEqual(result.url, 'https://example.com/article')
  })

  await test('collects favicon link tags', () => {
    const result = runInDom(OG_PAGE)
    assert.ok(result.faviconLinks.length > 0)
    assert.ok(result.faviconLinks[0].href.includes('favicon'))
  })

  await test('falls back to twitter: tags', () => {
    const result = runInDom(TWITTER_PAGE)
    assert.strictEqual(result.title, 'Twitter Title')
    assert.strictEqual(result.author, '@handle')
  })

  await test('returns jsonLd object from script tag', () => {
    const result = runInDom(JSONLD_PAGE)
    assert.ok(result.jsonLd !== null)
    assert.strictEqual((result.jsonLd as any)?.headline, 'LD Title')
  })

  return summary('DOM Extractor')
}
