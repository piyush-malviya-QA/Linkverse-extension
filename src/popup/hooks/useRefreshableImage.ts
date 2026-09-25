import { useCallback, useEffect, useRef, useState } from 'react'
import { sendMessage } from '../lib/api'
import { getServerThumbnail } from '../lib/serverThumbnail'
import { isImageExpiringSoon } from '../../utils/imageExpiry'

type Stage = 'original' | 'refreshed' | 'server'

interface State {
  /** Which link + stored image this state belongs to; a mismatch means the
   * link or its stored image changed and the chain starts over. */
  key: string
  override: string | null
  failed: boolean
}

/**
 * A saved link's preview image that heals itself when its signed CDN URL has
 * expired. Pass the returned `onError` to the image's onError. Fallback chain:
 *   1. the stored `image`
 *   2. a fresh image the worker re-scrapes from the page (REFRESH_LINK_IMAGE,
 *      which also saves it and syncs it)
 *   3. the server's re-hosted copy (lib/serverThumbnail.ts; off by default)
 *   4. `src: null` so the caller shows its own fallback
 * A stored URL whose signature has already expired skips step 1, since it
 * would only 403. Pass `null` for images that aren't a saved link's (e.g. the
 * current-tab preview): the stored image is returned untouched.
 * Mobile counterpart: Linkverse/hooks/useRefreshableImage.ts.
 */
export function useRefreshableImage(
  link: { id: string; image?: string } | null,
  image?: string,
): { src: string | null; onError: () => void } {
  const id = link?.id
  const stored = link ? link.image : image
  const key = `${id}|${stored}`
  const expired = !!id && isImageExpiringSoon(stored, 0)

  const [state, setState] = useState<State>({ key, override: null, failed: false })
  const current = state.key === key ? state : { key, override: null, failed: false }

  const stage = useRef<{ key: string; stage: Stage }>({ key, stage: 'original' })
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const onError = useCallback(async () => {
    const settle = (next: Partial<State>) => {
      if (mounted.current) setState({ key, override: null, failed: false, ...next })
    }
    if (!id) return settle({ failed: true })
    if (stage.current.key !== key) stage.current = { key, stage: 'original' }
    const from = stage.current.stage

    if (from === 'original') {
      stage.current.stage = 'refreshed'
      const resp = await sendMessage({ type: 'REFRESH_LINK_IMAGE', id }).catch(() => null)
      const fresh = resp?.type === 'IMAGE_REFRESHED' ? resp.image : null
      if (fresh && fresh !== stored) return settle({ override: fresh })
    }

    if (from !== 'server') {
      stage.current.stage = 'server'
      const serverSrc = await getServerThumbnail(id)
      if (serverSrc) return settle({ override: serverSrc })
    }

    settle({ failed: true })
  }, [id, stored, key])

  // Already-expired signature: go straight to the refresh instead of waiting
  // for the 403.
  useEffect(() => {
    if (expired) onError()
  }, [expired, onError])

  if (!stored || current.failed) return { src: null, onError }
  return { src: current.override ?? (expired ? null : stored), onError }
}
