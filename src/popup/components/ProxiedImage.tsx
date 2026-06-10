import React, { useState, useEffect } from 'react'
import type { SWMessage, SWResponse } from '../../shared/messages'

interface Props {
  src: string
  alt: string
  className?: string
  onError?: () => void
}

function sendMessage(msg: SWMessage): Promise<SWResponse> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response: SWResponse) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError)
      resolve(response)
    })
  })
}

export function ProxiedImage({ src, alt, className = '', onError }: Props) {
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!src) return
    setFailed(false)
    setDataUrl(null)

    const img = new Image()
    img.onload = () => setDataUrl(src)
    img.onerror = () => {
      sendMessage({ type: 'FETCH_IMAGE', url: src })
        .then((resp) => {
          if (resp.type === 'IMAGE_DATA' && resp.dataUrl) {
            setDataUrl(resp.dataUrl)
          } else {
            setFailed(true)
            onError?.()
          }
        })
        .catch(() => {
          setFailed(true)
          onError?.()
        })
    }
    img.src = src
  }, [src])

  if (failed || !dataUrl) {
    return (
      <div className={`bg-panel flex items-center justify-center ${className}`}>
        <span className="text-faint text-xs">🖼</span>
      </div>
    )
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      className={className}
      onError={() => {
        setFailed(true)
        onError?.()
      }}
    />
  )
}
