import React from 'react'
import { cx } from './cx'
import { initials } from '../../lib/format'

export function Avatar({ name, size = 28, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      className={cx('inline-flex items-center justify-center rounded-full bg-accent-gradient text-on-accent font-semibold shrink-0 select-none', className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden
    >
      {initials(name || '?')}
    </span>
  )
}
