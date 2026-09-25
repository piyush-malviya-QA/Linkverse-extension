import { useCallback, useEffect, useRef, useState } from 'react'
import { sendMessage } from '../lib/api'
import { getImageExpiry } from '../../utils/imageExpiry'

interface State {
  /** Which link + stored image this state belongs to; a mismatch means the
   * link or its stored image changed and the chain starts over. */
  key: string
  override: string | null
  failed: boolean
}

interface RefreshableLink {
  id: string
  image?: string
  imageExpiresAt?: string
}

/** Prefer the stored column (set at save/refresh time — background/analyze.ts,
 * background/refreshImage.ts). A link saved before that column existed has it
 * unset, so fall back to parsing the image URL directly; it gets a stored
 * value the next time it's refreshed. */
function isExpired(image: string | undefined, imageExpiresAt: string | undefined): boolean {
  if (!image) return false
  const expiry = imageExpiresAt ? Date.parse(imageExpiresAt) : getImageExpiry(image)
  return expiry !== null && !isNaN(expiry) && expiry <= Date.now()
}

/**
 * A saved link's preview image that heals itself when its signed CDN URL has
 * expired. Pass the returned `onError` to the image's onError. Fallback chain:
 *   1. the stored `image`
 *   2. a fresh image the worker re-scrapes from the page (REFRESH_LINK_IMAGE,
 *      which also saves the new URL + its expiry and syncs both)
 *   3. `src: null` so the caller shows its own fallback (the favicon)
 * A stored URL whose signature has already expired skips step 1, since it
 * would only 403. Pass `null` for images that aren't a saved link's (e.g. the
 * current-tab preview): the stored image is returned untouched.
 * Mobile counterpart: Linkverse/hooks/useRefreshableImage.ts.
 */
export function useRefreshableImage(
  link: RefreshableLink | null,
  image?: string,
): { src: string | null; onError: () => void } {
  const id = link?.id
  const stored = link ? link.image : image
  const expiresAt = link?.imageExpiresAt
  const key = `${id}|${stored}`
  const expired = !!id && isExpired(stored, expiresAt)

  const [state, setState] = useState<State>({ key, override: null, failed: false })
  const current = state.key === key ? state : { key, override: null, failed: false }

  const refreshedFor = useRef<string | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const onError = useCallback(async () => {
    if (!id) {
      if (mounted.current) setState({ key, override: null, failed: true })
      return
    }
    if (refreshedFor.current === key) {
      if (mounted.current) setState({ key, override: null, failed: true })
      return
    }
    refreshedFor.current = key

    const resp = await sendMessage({ type: 'REFRESH_LINK_IMAGE', id }).catch(() => null)
    const fresh = resp?.type === 'IMAGE_REFRESHED' ? resp.image : null
    if (!mounted.current) return
    setState({ key, override: fresh && fresh !== stored ? fresh : null, failed: !fresh || fresh === stored })
  }, [id, stored, key])

  // Already-expired signature: go straight to the refresh instead of waiting
  // for the 403.
  useEffect(() => {
    if (expired) onError()
  }, [expired, onError])

  if (!stored || current.failed) return { src: null, onError }
  return { src: current.override ?? (expired ? null : stored), onError }
}
