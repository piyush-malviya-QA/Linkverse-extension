import 'fake-indexeddb/auto'
import { test, assert, summary } from './helpers'
import { setActiveStore } from '../src/background/ydoc'
import type { Link } from '../src/types/interfaces'

function makeLink(overrides: Partial<Link> = {}): Link {
  return {
    id: crypto.randomUUID(),
    url: 'https://example.com/article',
    title: 'Example Article',
    description: 'A test article',
    domain: 'example.com',
    status: 'ok',
    favicon: 'https://example.com/favicon.ico',
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

export async function runDbTests() {
  // Activate an isolated per-user-style store and reset it before each run to
  // prevent test pollution. db.ts operates on whatever store is active.
  const store = await setActiveStore('linkverse-test')
  store.links.clear()
  store.collections.clear()

  const { saveLink, findByUrl } = await import('../src/background/db')

  await test('saveLink stores a link and returns it', async () => {
    const link = makeLink({ url: 'https://test.com/1' })
    const saved = await saveLink(link, [])
    assert.strictEqual(saved.url, link.url)
    assert.strictEqual(saved.title, link.title)
  })

  await test('saveLink detects duplicate by url and returns existing', async () => {
    const link = makeLink({ url: 'https://test.com/dup' })
    await saveLink(link, [])
    const result = await saveLink({ ...link, id: 'new-id' }, [])
    assert.strictEqual(result.id, link.id)  // same id = duplicate detected
  })

  await test('findByUrl returns link for exact url match', async () => {
    const link = makeLink({ url: 'https://test.com/find' })
    await saveLink(link, [])
    const found = await findByUrl('https://test.com/find')
    assert.ok(found)
    assert.strictEqual(found!.id, link.id)
  })

  await test('findByUrl returns null for unknown url', async () => {
    const found = await findByUrl('https://never-saved.com/x')
    assert.strictEqual(found, null)
  })

  await test('saveLink stores tags on the link', async () => {
    const link = makeLink({ url: 'https://test.com/tagged' })
    const saved = await saveLink(link, ['react', 'frontend'])
    assert.deepStrictEqual(saved.tags, ['react', 'frontend'])
  })

  return summary('DB')
}
