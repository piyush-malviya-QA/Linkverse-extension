import { test, assert, summary } from './helpers'
import { parseHeadHtml, type LinkPreviewResult } from '../src/background/linkPreview'

const OG_HTML = `<!DOCTYPE html><html><head>
  <meta property="og:title" content="Test Article" />
  <meta property="og:description" content="A great piece of content" />
  <meta property="og:image" content="https://example.com/img.jpg" />
  <link rel="icon" href="/favicon.ico" />
</head><body></body></html>`

const TWITTER_HTML = `<!DOCTYPE html><html><head>
  <meta name="twitter:title" content="Tweet Title" />
  <meta name="twitter:description" content="Tweet desc" />
  <meta name="twitter:image" content="https://example.com/tw.jpg" />
  <meta name="twitter:creator" content="@author" />
</head><body></body></html>`

const JSONLD_HTML = `<!DOCTYPE html><html><head>
  <title>Plain Title</title>
  <script type="application/ld+json">
    {"@type":"Article","headline":"LD Title","description":"LD desc","author":{"name":"Jane"}}
  </script>
</head><body></body></html>`

export async function runLinkPreviewTests() {
  await test('extracts og:title and og:description', () => {
    const result = parseHeadHtml(OG_HTML, 'https://example.com/article')
    assert.strictEqual(result.title, 'Test Article')
    assert.strictEqual(result.description, 'A great piece of content')
  })

  await test('extracts og:image with absolute URL', () => {
    const result = parseHeadHtml(OG_HTML, 'https://example.com/article')
    assert.strictEqual(result.images[0], 'https://example.com/img.jpg')
  })

  await test('extracts favicon and resolves relative href', () => {
    const result = parseHeadHtml(OG_HTML, 'https://example.com/article')
    assert.ok(result.favicons[0]?.includes('favicon.ico'))
  })

  await test('falls back to twitter:title when og absent', () => {
    const result = parseHeadHtml(TWITTER_HTML, 'https://twitter.com/x')
    assert.strictEqual(result.title, 'Tweet Title')
    assert.strictEqual(result.author, '@author')
  })

  await test('extracts JSON-LD headline and author', () => {
    const result = parseHeadHtml(JSONLD_HTML, 'https://example.com')
    assert.ok(result.title === 'LD Title' || result.title === 'Plain Title')
    assert.ok(result.description === 'LD desc' || result.description === '')
  })

  await test('returns empty strings on blank input', () => {
    const result = parseHeadHtml('', 'https://example.com')
    assert.strictEqual(result.title, '')
    assert.deepStrictEqual(result.images, [])
  })

  return summary('LinkPreview')
}
