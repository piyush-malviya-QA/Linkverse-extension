import { test, assert, summary } from './helpers'

// Minimal chrome shim — must come before unfurlPolicy import. Added to the
// existing global (chromeFake.ts's storage) rather than replacing it.
;(globalThis as any).chrome = {
  ...(globalThis as any).chrome,
  declarativeNetRequest: {
    RuleActionType: { MODIFY_HEADERS: 'modifyHeaders' },
    HeaderOperation: { SET: 'set' },
    ResourceType: { XMLHTTPREQUEST: 'xmlhttprequest', MAIN_FRAME: 'main_frame' },
  },
}

export async function runDnrPolicyTests() {
  // Dynamic import AFTER the shim is installed
  const { buildDnrRules, UNFURL_BOT_POLICIES } = await import('../src/background/unfurlPolicy')

  await test('buildDnrRules returns one rule per policy entry', () => {
    const rules = buildDnrRules()
    assert.strictEqual(rules.length, UNFURL_BOT_POLICIES.length)
  })

  await test('each rule has a unique positive integer id', () => {
    const rules = buildDnrRules()
    const ids = rules.map(r => r.id)
    assert.strictEqual(new Set(ids).size, ids.length)
    assert.ok(ids.every(id => Number.isInteger(id) && id > 0))
  })

  await test('Facebook policy maps to facebookexternalhit UA', () => {
    const rules = buildDnrRules()
    const fbRule = rules.find(r =>
      (r.condition as any).requestDomains?.includes('facebook.com')
    )
    assert.ok(fbRule, 'Facebook rule not found')
    const header = (fbRule!.action as any).requestHeaders?.[0]
    assert.strictEqual(header?.header?.toLowerCase(), 'user-agent')
    assert.ok(header?.value?.includes('facebookexternalhit'))
  })

  await test('Twitter policy maps to Twitterbot UA', () => {
    const rules = buildDnrRules()
    const twRule = rules.find(r =>
      (r.condition as any).requestDomains?.includes('twitter.com')
    )
    assert.ok(twRule)
    const ua = (twRule!.action as any).requestHeaders?.[0]?.value
    assert.ok(ua?.includes('Twitterbot'))
  })

  await test('all rules have requestDomains and resourceTypes', () => {
    const rules = buildDnrRules()
    assert.ok(rules.every(r =>
      Array.isArray((r.condition as any).requestDomains) &&
      Array.isArray((r.condition as any).resourceTypes)
    ))
  })

  return summary('DNR Policy')
}
