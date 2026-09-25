import { supabase } from '../../shared/supabase'
import { SERVER_THUMBNAILS_ENABLED, SUBSCRIPTION_STORAGE_KEY } from '../../shared/supabaseConfig'

const PRO_STATUSES = new Set(['active', 'trialing'])
const SIGNED_URL_TTL_S = 7 * 24 * 60 * 60
// Popup-lifetime memo; a popup never lives anywhere near the signed URL's TTL.
const cache = new Map<string, string | null>()

/** Signed URL of the server's permanent copy of this link's preview image,
 * or null when the feature is off, the user isn't a signed-in Pro user, or
 * the server hasn't re-hosted this link. Last resort after the worker's
 * re-scrape (REFRESH_LINK_IMAGE) has failed. Mobile: Linkverse/utils/serverThumbnail.ts. */
export async function getServerThumbnail(linkId: string): Promise<string | null> {
  if (!SERVER_THUMBNAILS_ENABLED) return null
  if (cache.has(linkId)) return cache.get(linkId) ?? null

  try {
    const res = await chrome.storage.local.get(SUBSCRIPTION_STORAGE_KEY)
    const status = res[SUBSCRIPTION_STORAGE_KEY] as string | null | undefined
    if (!status || !PRO_STATUSES.has(status)) return null

    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return null

    const { data: row } = await supabase
      .from('link_thumbnails')
      .select('storage_path')
      .eq('user_id', session.user.id)
      .eq('link_id', linkId)
      .eq('status', 'ok')
      .maybeSingle()

    let signedUrl: string | null = null
    if (row?.storage_path) {
      const { data } = await supabase.storage.from('thumbnails').createSignedUrl(row.storage_path, SIGNED_URL_TTL_S)
      signedUrl = data?.signedUrl ?? null
    }
    cache.set(linkId, signedUrl)
    return signedUrl
  } catch {
    return null
  }
}
