import React from 'react'
import { cx } from './cx'

interface Props {
  icon: React.ReactNode
  title: string
  body?: React.ReactNode
  action?: React.ReactNode
  className?: string
}

export function EmptyState({ icon, title, body, action, className }: Props) {
  return (
    <div className={cx('flex flex-col items-center justify-center text-center px-6 py-10 animate-fade-in', className)}>
      <div className="relative mb-4">
        <div className="absolute inset-0 rounded-full bg-accent/25 blur-xl" aria-hidden />
        <div className="relative w-14 h-14 rounded-lg bg-surface border border-line shadow-2 flex items-center justify-center text-accent-bright">
          {icon}
        </div>
      </div>
      <p className="font-display text-base font-semibold text-ink">{title}</p>
      {body && <div className="text-xs text-ink-2 mt-1 max-w-[260px]">{body}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
