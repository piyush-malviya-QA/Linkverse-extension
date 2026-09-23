import React from 'react'
import logo from '../assets/logo-128.png'
import { cx } from './ui/cx'

export function Brand({ size = 26, wordmark = true, className }: { size?: number; wordmark?: boolean; className?: string }) {
  return (
    <div className={cx('flex items-center gap-2 select-none', className)}>
      <img src={logo} alt="" width={size} height={size} className="rounded-[7px] shadow-glow" />
      {wordmark && <span className="font-display text-[15px] font-bold tracking-tight text-ink">Linkverse</span>}
    </div>
  )
}
