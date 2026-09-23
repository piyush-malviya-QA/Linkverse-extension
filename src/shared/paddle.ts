// "Get Pro" handoff (extension).
//
// Manifest V3 disallows loading remotely-hosted, unreviewed code
// (https://developer.chrome.com/docs/extensions/develop/migrate/improve-security#remove-remote-code),
// which rules out embedding Paddle.js (loaded from cdn.paddle.com) directly
// inside the extension, and the previous hosted-checkout-in-a-new-tab
// approach couldn't check subscription status or offer cancellation. Instead,
// checkout always happens on the website: this mints a one-time sign-in token
// for the already-authenticated user (via the create-handoff Edge Function)
// and opens the website's /pricing page in a new tab, already signed in as
// the same account. Payment, success messaging, and subscription management
// all live on the website.

import { SUPABASE_URL } from './supabaseConfig'
import { supabase } from './supabase'

const CREATE_HANDOFF_URL = `${SUPABASE_URL}/functions/v1/create-handoff`
const WEBSITE_URL = 'https://geassforge.com'

export type OpenGetProResult =
  | { status: 'opened' }
  | { status: 'not-signed-in' }
  | { status: 'error'; message: string }

/**
 * Mints a handoff token for the signed-in user and opens the website's
 * pricing page in a new tab, already authenticated as the same account.
 */
function watchCheckoutTab(tabId: number): void {
  function listener(
    id: number,
    info: chrome.tabs.TabChangeInfo,
  ): void {
    if (id !== tabId) return
    if (info.url?.includes('subscribed=true')) {
      chrome.tabs.onUpdated.removeListener(listener)
      chrome.runtime.sendMessage({ type: 'SYNC_NOW' }).catch(() => {})
    }
  }
  chrome.tabs.onUpdated.addListener(listener)
}

export async function openGetPro(): Promise<OpenGetProResult> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session) return { status: 'not-signed-in' }

  try {
    const resp = await fetch(CREATE_HANDOFF_URL, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
    if (!resp.ok) {
      return { status: 'error', message: `create-handoff failed: ${resp.status}` }
    }
    const { token_hash } = (await resp.json()) as { token_hash: string }

    const url = new URL(`${WEBSITE_URL}/linkverse/auth/handoff`)
    url.searchParams.set('token_hash', token_hash)
    url.searchParams.set('next', '/linkverse/pricing')

    const tab = await chrome.tabs.create({ url: url.toString() })
    watchCheckoutTab(tab.id!)
    return { status: 'opened' }
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : String(err) }
  }
}
