import React, { forwardRef } from 'react'
import { Loader2 } from 'lucide-react'
import { cx } from './cx'
import { Tooltip } from './Tooltip'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost'
type Size = 'sm' | 'md' | 'lg'

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-accent-gradient text-on-accent shadow-glow hover:brightness-110 active:brightness-95',
  secondary:
    'bg-surface-3 text-ink border border-line hover:border-line-strong hover:bg-surface-3/80',
  ghost: 'text-ink-2 hover:text-ink hover:bg-surface-3',
  danger: 'bg-danger text-on-accent hover:brightness-110',
  'danger-ghost': 'text-danger hover:bg-danger/10',
}

const SIZES: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-xs gap-1.5 rounded-sm',
  md: 'h-8 px-3 text-sm gap-2 rounded-sm',
  lg: 'h-10 px-4 text-sm gap-2 rounded-md font-semibold',
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: React.ReactNode
  block?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center font-medium whitespace-nowrap select-none',
        'transition-[background-color,color,border-color,filter,transform] duration-fast ease-out',
        'active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none',
        VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="animate-spin" size={size === 'sm' ? 13 : 15} /> : icon}
      {children}
    </button>
  )
})

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
  tooltipAlign?: 'start' | 'center' | 'end'
  size?: 'sm' | 'md'
  active?: boolean
  tone?: 'default' | 'danger' | 'accent'
  shortcut?: string
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, tooltipSide = 'bottom', tooltipAlign = 'center', size = 'md', active, tone = 'default', shortcut, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <Tooltip label={label} side={tooltipSide} align={tooltipAlign} shortcut={shortcut}>
      <button
        ref={ref}
        type={type}
        aria-label={label}
        aria-pressed={active}
        className={cx(
          'inline-flex items-center justify-center shrink-0 rounded-sm',
          'transition-colors duration-fast ease-out disabled:opacity-40 disabled:pointer-events-none',
          size === 'sm' ? 'w-7 h-7' : 'w-8 h-8',
          active
            ? 'text-accent-bright bg-accent/15'
            : tone === 'danger'
              ? 'text-ink-2 hover:text-danger hover:bg-danger/10'
              : tone === 'accent'
                ? 'text-accent-bright hover:bg-accent/15'
                : 'text-ink-2 hover:text-ink hover:bg-surface-3',
          className,
        )}
        {...rest}
      >
        {children}
      </button>
    </Tooltip>
  )
})
