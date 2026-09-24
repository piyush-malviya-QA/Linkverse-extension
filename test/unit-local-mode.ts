import 'fake-indexeddb/auto'
import { test, assert, summary } from './helpers'
import { storage } from './chromeFake'
import type { Link } from '../src/types/interfaces'

function makeLink(overrides: Partial<Link> = {}): Link {
  return {
    id: crypto.randomUUID(),
    url: `https://example.com/${crypto.randomUUID()}`,
    title: 'Example',
    description: '',
    domain: 'example.com',
    status: 'ok',
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

// A fresh install with nobody signed in: the worker's CRUD path runs against
// the device-local store, and signing in later keeps those links.
export async function runLocalModeTests() {
  const { ensureStore, syncActiveUser, LOCAL_DB, userDbName } = await import('../src/background/activeStore')
  const { getActiveStore } = await import('../src/background/ydoc')
  const db = await import('../src/background/db')

  storage.clear()

  await test('no signed-in user activates the local store', async () => {
    assert.strictEqual(await ensureStore(), null)
    assert.strictEqual(getActiveStore().dbName, LOCAL_DB)
  })

  const saved = makeLink({ url: 'https://local.test/one' })

  await test('save, list, edit and delete work without an account', async () => {
    await db.saveLink(saved, ['later'])
    const other = await db.saveLink(makeLink({ url: 'https://local.test/two' }), [])
    assert.strictEqual((await db.listLinks()).length, 2)
    await db.patchLink(saved.id, { title: 'Edited' })
    assert.strictEqual((await db.lookupUrl('https://local.test/one'))?.title, 'Edited')
    assert.ok(await db.deleteLink(other.id))
    assert.deepStrictEqual((await db.listLinks()).map(l => l.id), [saved.id])
  })

  await test('sync is a no-op signed out', async () => {
    assert.deepStrictEqual(await syncActiveUser(), { ok: false, reason: 'not-signed-in' })
    assert.deepStrictEqual([...storage.keys()].filter(k => k.startsWith('lv-outbox-')), [])
  })

  await test('signing in keeps links saved while signed out', async () => {
    storage.set('lv_active_user', 'u-local-test')
    assert.strictEqual(await ensureStore(), 'u-local-test')
    assert.strictEqual(getActiveStore().dbName, userDbName('u-local-test'))
    const links = await db.listLinks()
    assert.deepStrictEqual(links.map(l => l.id), [saved.id])
    assert.strictEqual(links[0].title, 'Edited')
    assert.deepStrictEqual(links[0].tags, ['later'])
  })

  await test('the local store is empty after the merge', async () => {
    storage.delete('lv_active_user')
    assert.strictEqual(await ensureStore(), null)
    assert.deepStrictEqual(await db.listLinks(), [])
  })

  return summary('local mode')
}
