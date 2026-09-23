import { describe, it, expect, beforeEach } from 'vitest'

// Behaves like Chrome's dynamic rule store: each update is atomic (removals,
// then additions) and rejects an added id that is still present.
let rules: chrome.declarativeNetRequest.Rule[] = []
;(globalThis as unknown as { chrome: unknown }).chrome = {
  declarativeNetRequest: {
    RuleActionType: { MODIFY_HEADERS: 'modifyHeaders' },
    HeaderOperation: { SET: 'set' },
    ResourceType: { XMLHTTPREQUEST: 'xmlhttprequest' },
    getDynamicRules: async () => rules.map((r) => ({ ...r })),
    updateDynamicRules: async ({ removeRuleIds = [], addRules = [] }: { removeRuleIds?: number[]; addRules?: chrome.declarativeNetRequest.Rule[] }) => {
      await Promise.resolve()
      const next = rules.filter((r) => !removeRuleIds.includes(r.id))
      for (const r of addRules) {
        if (next.some((x) => x.id === r.id)) throw new Error(`Rule with id ${r.id} does not have a unique ID.`)
        next.push(r)
      }
      rules = next
    },
  },
}

const { installUnfurlRules, buildDnrRules } = await import('../unfurlPolicy')

describe('installUnfurlRules', () => {
  beforeEach(() => { rules = [] })

  it('survives two installs racing from the same snapshot (worker start + onInstalled)', async () => {
    await Promise.all([installUnfurlRules(), installUnfurlRules()])
    expect(rules.map((r) => r.id).sort()).toEqual(buildDnrRules().map((r) => r.id).sort())
  })

  it('replaces stale rules left from an older version', async () => {
    rules = [{ id: 1, priority: 1, action: { type: 'block' }, condition: {} } as unknown as chrome.declarativeNetRequest.Rule,
             { id: 99, priority: 1, action: { type: 'block' }, condition: {} } as unknown as chrome.declarativeNetRequest.Rule]
    await installUnfurlRules()
    expect(rules.map((r) => r.id).sort((a, b) => a - b)).toEqual(buildDnrRules().map((r) => r.id))
  })
})
