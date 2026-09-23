import React from 'react'
import { cx } from './cx'

export function Kbd({ children, tone = 'default', className }: { children: React.ReactNode; tone?: 'default' | 'inverse'; className?: string }) {
  return (
    <kbd
      className={cx(
        'inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-[5px]',
        'font-sans text-[10px] font-semibold leading-none',
        tone === 'inverse'
          ? 'bg-bg/20 text-bg'
          : 'bg-surface-3 text-ink-2 border border-line shadow-1',
        className,
      )}
    >
      {children}
    </kbd>
  )
}
