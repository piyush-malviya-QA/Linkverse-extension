import { test, assert, summary } from './helpers'
import type { DomMetadata } from '../src/background/domExtractor'

// analyzeActiveTab calls fetchOEmbed which uses fetch — mock it so tests don't hit the network
;(globalThis as any).fetch = async () => ({ ok: false, json: async () => ({}) })

export async function runAnalyzeTests() {
  const { analyzeActiveTab } = await import('../src/background/analyze')

  function makeDomMeta(overrides: Partial<DomMetadata> = {}): DomMetadata {
    return {
      url: 'https://example.com/article',
      title: 'Test Title',
      description: 'Test description',
      image: 'https://example.com/img.jpg',
      faviconLinks: [{ href: 'https://example.com/favicon.ico', rel: 'icon', sizes: '32x32' }],
      jsonLd: null,
      ...overrides,
    }
  }

  await test('analyzeActiveTab uses canonical URL from domMeta', async () => {
    const result = await analyzeActiveTab(
      makeDomMeta({ url: 'https://example.com/canonical' }),
      'https://example.com/raw-tab-url',
    )
    assert.strictEqual(result.cleanedUrl, 'https://example.com/canonical')
  })

  await test('analyzeActiveTab falls back to tabUrl when domMeta.url is empty', async () => {
    const result = await analyzeActiveTab(
      makeDomMeta({ url: '' }),
      'https://example.com/tab',
    )
    assert.ok(result.cleanedUrl.includes('example.com'))
  })

  await test('analyzeActiveTab extracts domain', async () => {
    const result = await analyzeActiveTab(makeDomMeta(), 'https://example.com/')
    assert.strictEqual(result.domain, 'example.com')
  })

  await test('analyzeActiveTab includes title from domMeta', async () => {
    const result = await analyzeActiveTab(makeDomMeta({ title: 'My Page' }), 'https://example.com/')
    assert.strictEqual(result.title, 'My Page')
  })

  await test('analyzeActiveTab picks favicon from faviconLinks[0]', async () => {
    const result = await analyzeActiveTab(makeDomMeta(), 'https://example.com/')
    assert.ok(result.favicon.includes('favicon'))
  })

  await test('analyzeActiveTab returns status ok for page loaded in browser', async () => {
    const result = await analyzeActiveTab(makeDomMeta(), 'https://example.com/')
    assert.strictEqual(result.status, 'ok')
  })

  return summary('Analyze')
}
