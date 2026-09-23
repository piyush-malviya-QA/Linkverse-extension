import React, { forwardRef } from 'react'
import { Search, X } from 'lucide-react'
import { cx } from './cx'
import { Kbd } from './Kbd'

const FIELD =
  'w-full bg-surface text-ink placeholder:text-ink-3 border border-line rounded-sm ' +
  'transition-[border-color,box-shadow] duration-fast ease-out ' +
  'hover:border-line-strong focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-accent/20'

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={cx(FIELD, 'h-9 px-3 text-sm', invalid && '!border-danger focus:!ring-danger/20', className)}
        {...rest}
      />
    )
  },
)

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cx(FIELD, 'px-3 py-2 text-sm resize-none', className)} {...rest} />
  },
)

export function Field({ label, hint, error, children, htmlFor }: {
  label: string
  hint?: React.ReactNode
  error?: string | null
  htmlFor?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-ink-2">{label}</label>
      {children}
      {error ? <p className="text-2xs text-danger">{error}</p> : hint ? <div className="text-2xs text-ink-3">{hint}</div> : null}
    </div>
  )
}

interface SearchProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'size'> {
  value: string
  onChange: (v: string) => void
  shortcut?: string
  size?: 'md' | 'lg'
}

export const SearchField = forwardRef<HTMLInputElement, SearchProps>(function SearchField(
  { value, onChange, shortcut = '/', size = 'md', className, ...rest },
  ref,
) {
  return (
    <div className={cx('relative flex items-center', className)}>
      <Search size={15} className="absolute left-3 text-ink-3 pointer-events-none" aria-hidden />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape' && value) { e.stopPropagation(); onChange('') }
        }}
        className={cx(
          FIELD,
          '[&::-webkit-search-cancel-button]:hidden pl-9 pr-10 text-sm',
          size === 'lg' ? 'h-10 rounded-md' : 'h-9',
        )}
        {...rest}
      />
      <div className="absolute right-2 flex items-center">
        {value ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onChange('')}
            className="w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-ink-3 hover:text-ink hover:bg-surface-3"
          >
            <X size={14} />
          </button>
        ) : shortcut ? (
          <Kbd>{shortcut}</Kbd>
        ) : null}
      </div>
    </div>
  )
})
