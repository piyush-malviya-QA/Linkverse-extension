import React, { useState } from 'react'
import { cx } from './cx'
import { ProxiedImage } from '../ProxiedImage'
import { useRefreshableImage } from '../../hooks/useRefreshableImage'

// Deterministic tint for the letter fallback, from the domain.
const TINTS = ['bg-accent/15 text-accent-bright', 'bg-ok/15 text-ok', 'bg-warn/15 text-warn', 'bg-danger/15 text-danger', 'bg-ink/10 text-ink-2']

function tintFor(domain: string): string {
  let h = 0
  for (let i = 0; i < domain.length; i++) h = (h * 31 + domain.charCodeAt(i)) | 0
  return TINTS[Math.abs(h) % TINTS.length]
}

interface Props {
  domain: string
  favicon?: string
  image?: string
  size?: number
  /** thumb = prefer the preview image; icon = favicon only */
  mode?: 'thumb' | 'icon'
  className?: string
  /** Saved link this preview belongs to; lets an expired image self-refresh. */
  linkId?: string
  imageExpiresAt?: string
}

/** Preview thumbnail / favicon tile with a lettered fallback. */
export function Favicon({ domain, favicon, image, size = 40, mode = 'thumb', className, linkId, imageExpiresAt }: Props) {
  const [broken, setBroken] = useState(false)
  const { src: imageSrc, onError: onImageError } =
    useRefreshableImage(linkId ? { id: linkId, image, imageExpiresAt } : null, image)
  const src = mode === 'thumb' ? imageSrc || favicon : favicon
  const isThumb = mode === 'thumb' && !!imageSrc && src === imageSrc
  const letter = (domain.replace(/^www\./, '')[0] || '•').toUpperCase()
  const radius = size >= 32 ? 'rounded-sm' : 'rounded-[4px]'

  if (!src || broken) {
    return (
      <span
        aria-hidden
        className={cx('inline-flex items-center justify-center shrink-0 font-display font-semibold select-none', radius, tintFor(domain), className)}
        style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.42)) }}
      >
        {letter}
      </span>
    )
  }

  return (
    <span
      className={cx('relative inline-flex items-center justify-center shrink-0 overflow-hidden bg-surface-3 border border-line', radius, className)}
      style={{ width: size, height: size }}
    >
      <ProxiedImage
        src={src}
        alt=""
        onError={isThumb ? onImageError : () => setBroken(true)}
        className={isThumb ? 'w-full h-full object-cover' : 'w-[62%] h-[62%] object-contain'}
      />
    </span>
  )
}
