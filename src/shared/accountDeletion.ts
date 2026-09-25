// Account deletion runs on the website (it cancels billing and needs the
// service role), so the extension only hands off: mint a one-time sign-in
// token via create-handoff and open the website's delete-account page in a
// new tab, already signed in as the same account. Same flow as openGetPro().

import { SUPABASE_URL } from './supabaseConfig'
import { supabase } from './supabase'

const CREATE_HANDOFF_URL = `${SUPABASE_URL}/functions/v1/create-handoff`
const WEBSITE_URL = 'https://geassforge.com'

export type OpenDeleteAccountResult =
  | { status: 'opened' }
  | { status: 'not-signed-in' }
  | { status: 'error'; message: string }

export async function openDeleteAccount(): Promise<OpenDeleteAccountResult> {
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
    url.searchParams.set('next', '/linkverse/dashboard/delete-account')

    await chrome.tabs.create({ url: url.toString() })
    return { status: 'opened' }
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : String(err) }
  }
}
