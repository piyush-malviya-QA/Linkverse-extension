import React from 'react'
import { cx } from './cx'

interface Props {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}

export function Switch({ checked, onChange, label, description, disabled }: Props) {
  return (
    <label className={cx('flex items-center gap-3 py-2 cursor-pointer', disabled && 'opacity-50 pointer-events-none')}>
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-ink">{label}</span>
        {description && <span className="block text-2xs text-ink-3 mt-0.5">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative w-9 h-5 rounded-full shrink-0 transition-colors duration-base ease-out',
          checked ? 'bg-accent' : 'bg-surface-3 border border-line-strong',
        )}
      >
        <span
          className={cx(
            'absolute left-0 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-on-accent shadow-1',
            'transition-transform duration-base ease-out',
            checked ? 'translate-x-[18px]' : 'translate-x-[2px]',
          )}
        />
      </button>
    </label>
  )
}
