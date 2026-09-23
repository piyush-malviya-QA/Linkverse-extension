import React, { useState, useEffect } from 'react'
import { sendMessage } from '../lib/api'

interface Props {
  src: string
  alt: string
  className?: string
  onError?: () => void
}

// Loads the image directly; if the site blocks hotlinking/CORS, asks the
// service worker to fetch it and hands back a data URL. Renders an empty
// placeholder until loaded; callers own the visual fallback via onError.
export function ProxiedImage({ src, alt, className = '', onError }: Props) {
  const [dataUrl, setDataUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!src) return
    let alive = true
    setDataUrl(null)
    const fail = () => { if (alive) onError?.() }

    const img = new Image()
    img.onload = () => { if (alive) setDataUrl(src) }
    img.onerror = () => {
      sendMessage({ type: 'FETCH_IMAGE', url: src })
        .then((resp) => {
          if (!alive) return
          if (resp.type === 'IMAGE_DATA' && resp.dataUrl?.startsWith('data:image')) {
            setDataUrl(resp.dataUrl)
          } else fail()
        })
        .catch(fail)
    }
    img.src = src
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])

  if (!dataUrl) return <span className={`block ${className}`} aria-hidden />

  return <img src={dataUrl} alt={alt} className={`block ${className}`} loading="lazy" decoding="async" onError={onError} />
}
