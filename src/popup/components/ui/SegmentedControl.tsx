import React, { useRef } from 'react'
import { cx } from './cx'

interface Option<T extends string> {
  value: T
  label: React.ReactNode
  count?: number
  icon?: React.ReactNode
  title?: string
}

interface Props<T extends string> {
  value: T
  onChange: (v: T) => void
  options: Option<T>[]
  label: string
  size?: 'sm' | 'md'
  className?: string
  fill?: boolean
}

/** Tablist with arrow-key roving focus. */
export function SegmentedControl<T extends string>({ value, onChange, options, label, size = 'md', className, fill }: Props<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const next = (i + d + options.length) % options.length
    onChange(options[next].value)
    refs.current[next]?.focus()
  }
  return (
    <div role="tablist" aria-label={label} className={cx('inline-flex p-0.5 gap-0.5 rounded-sm bg-surface-3/70 border border-line', fill && 'w-full', className)}>
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            ref={el => { refs.current[i] = el }}
            role="tab"
            type="button"
            title={o.title}
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onKeyDown={e => onKey(e, i)}
            onClick={() => onChange(o.value)}
            className={cx(
              'inline-flex items-center justify-center gap-1.5 rounded-[6px] font-medium whitespace-nowrap',
              'transition-[background-color,color,box-shadow] duration-fast ease-out',
              size === 'sm' ? 'h-6 px-2 text-2xs' : 'h-7 px-2.5 text-xs',
              fill && 'flex-1',
              on ? 'bg-surface text-ink shadow-1' : 'text-ink-2 hover:text-ink',
            )}
          >
            {o.icon}
            {o.label}
            {o.count !== undefined && o.count > 0 && (
              <span className={cx('tabular-nums text-2xs', on ? 'text-accent-bright' : 'text-ink-3')}>{o.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
