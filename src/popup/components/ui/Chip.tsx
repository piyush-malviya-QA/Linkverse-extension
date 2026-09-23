import React from 'react'
import { X } from 'lucide-react'
import { cx } from './cx'

interface Props {
  children: React.ReactNode
  selected?: boolean
  onClick?: () => void
  onRemove?: () => void
  color?: string | null
  count?: number
  icon?: React.ReactNode
  size?: 'sm' | 'md'
  className?: string
  title?: string
}

export function Chip({ children, selected, onClick, onRemove, color, count, icon, size = 'md', className, title }: Props) {
  const Tag = onClick ? 'button' : 'span'
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick, 'aria-pressed': selected } : {})}
      title={title}
      className={cx(
        'group/chip inline-flex items-center shrink-0 max-w-full rounded-full border font-medium',
        'transition-colors duration-fast ease-out',
        size === 'sm' ? 'h-[22px] px-2 gap-1 text-2xs' : 'h-7 px-2.5 gap-1.5 text-xs',
        selected
          ? 'bg-accent/15 border-accent/40 text-accent-bright'
          : 'bg-surface border-line text-ink-2',
        onClick && !selected && 'hover:border-line-strong hover:text-ink hover:bg-surface-3',
        className,
      )}
    >
      {color && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} aria-hidden />}
      {icon}
      <span className="truncate">{children}</span>
      {count !== undefined && (
        <span className={cx('tabular-nums', selected ? 'text-accent-bright/80' : 'text-ink-3')}>{count}</span>
      )}
      {onRemove && (
        <span
          role="button"
          tabIndex={0}
          aria-label="Remove"
          onClick={e => { e.stopPropagation(); onRemove() }}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onRemove() } }}
          className="-mr-1 ml-0.5 w-4 h-4 inline-flex items-center justify-center rounded-full opacity-70 hover:opacity-100 hover:bg-ink/10"
        >
          <X size={11} />
        </span>
      )}
    </Tag>
  )
}
