import { getDomain } from '../utils/urlUtils'

/** Translates the app's UNFURL_BOT_POLICIES into MV3 declarativeNetRequest rules.
 *  Called once at SW startup via chrome.declarativeNetRequest.updateDynamicRules().
 *  These rules rewrite User-Agent on SW fetch() calls to social-platform domains. */

export interface UnfurlBotPolicy {
  domains: string[]
  ua: string
}

// Single source of truth for unfurl UA policies; imported by linkPreview.ts.
export const UNFURL_BOT_POLICIES: UnfurlBotPolicy[] = [
  {
    domains: [
      'facebook.com','fb.com','fb.me','facebook.net','fbsbx.com','fbcdn.net',
      'instagram.com','instagr.am','cdninstagram.com','threads.net','threads.com',
      'messenger.com','m.me','whatsapp.com','whatsapp.net','meta.com','oculus.com','workplace.com',
    ],
    ua: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  },
  { domains: ['twitter.com','x.com'], ua: 'Twitterbot/1.0' },
  { domains: ['linkedin.com'], ua: 'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)' },
  { domains: ['slack.com'], ua: 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' },
  { domains: ['flipkart.com','fkrt.co','dl.flipkart.com'], ua: 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
]

export function pickUnfurlBotUA(url: string): string | null {
  const domain = getDomain(url)
  if (!domain) return null
  for (const policy of UNFURL_BOT_POLICIES) {
    if (policy.domains.some(d => domain === d || domain.endsWith('.' + d))) return policy.ua
  }
  return null
}

export function buildDnrRules(): chrome.declarativeNetRequest.Rule[] {
  return UNFURL_BOT_POLICIES.map((policy, index) => ({
    id: index + 1,
    priority: 1,
    action: {
      type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
      requestHeaders: [
        {
          header: 'User-Agent',
          operation: chrome.declarativeNetRequest.HeaderOperation.SET,
          value: policy.ua,
        },
      ],
    },
    condition: {
      requestDomains: policy.domains,
      resourceTypes: [
        chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST,
      ],
    },
  }))
}

export async function installUnfurlRules(): Promise<void> {
  const existing = await chrome.declarativeNetRequest.getDynamicRules()
  const newRules = buildDnrRules()
  // Also remove the ids we're about to add: removals apply before additions
  // within one atomic update, so a concurrent install (worker start racing
  // onInstalled) working from the same stale snapshot can't hit
  // "Rule with id N does not have a unique ID".
  const removeRuleIds = [...new Set([...existing.map(r => r.id), ...newRules.map(r => r.id)])]

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules: newRules,
  })
}
