import React, { useId, useMemo, useState } from 'react'
import { Hash, X } from 'lucide-react'
import { cx } from './ui/cx'
import { toTag } from '../lib/format'

interface Props {
  value: string[]
  onChange: (tags: string[]) => void
  suggestions?: string[]
  placeholder?: string
  autoFocus?: boolean
  onSubmit?: () => void
}

/** Token input: Enter/comma adds, Backspace on empty removes the last tag,
 * ↑/↓ + Enter/Tab picks from existing tags. ⌘/Ctrl+Enter submits the form. */
export function TagInput({ value, onChange, suggestions = [], placeholder = 'Add tags…', autoFocus, onSubmit }: Props) {
  const [input, setInput] = useState('')
  const [hi, setHi] = useState(0)
  const [focused, setFocused] = useState(false)
  const listId = useId()

  const matches = useMemo(() => {
    const q = toTag(input)
    return suggestions
      .filter(s => !value.includes(s) && (!q || s.includes(q)))
      .slice(0, 6)
  }, [input, suggestions, value])

  function add(raw: string) {
    const tag = toTag(raw)
    if (tag && !value.includes(tag)) onChange([...value, tag])
    setInput('')
    setHi(0)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const open = focused && matches.length > 0
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      if (input.trim()) add(input)
      onSubmit?.()
      e.preventDefault()
      return
    }
    if (open && e.key === 'ArrowDown') { e.preventDefault(); setHi(h => (h + 1) % matches.length); return }
    if (open && e.key === 'ArrowUp') { e.preventDefault(); setHi(h => (h - 1 + matches.length) % matches.length); return }
    if (e.key === 'Enter' || e.key === ',' || (e.key === 'Tab' && input)) {
      if (!input.trim() && e.key === 'Enter') {
        // Empty Enter submits the surrounding form (save).
        if (onSubmit) { e.preventDefault(); onSubmit() }
        return
      }
      e.preventDefault()
      add(open && input && matches[hi] ? matches[hi] : input)
      return
    }
    if (e.key === 'Backspace' && !input && value.length) onChange(value.slice(0, -1))
  }

  return (
    <div className="relative">
      <div
        className={cx(
          'flex flex-wrap items-center gap-1 min-h-9 px-2 py-1 rounded-sm border bg-surface',
          'transition-[border-color,box-shadow] duration-fast ease-out',
          focused ? 'border-accent ring-[3px] ring-accent/20' : 'border-line hover:border-line-strong',
        )}
      >
        <Hash size={14} className="text-ink-3 ml-0.5 shrink-0" aria-hidden />
        {value.map(tag => (
          <span key={tag} className="inline-flex items-center gap-0.5 h-6 pl-2 pr-0.5 rounded-full bg-accent/15 text-accent-bright text-xs font-medium animate-fade-in">
            {tag}
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={() => onChange(value.filter(t => t !== tag))}
              className="w-5 h-5 inline-flex items-center justify-center rounded-full hover:bg-accent/20"
            >
              <X size={11} />
            </button>
          </span>
        ))}
        <input
          value={input}
          autoFocus={autoFocus}
          onChange={e => {
            // Commas from paste/IME never fire a ',' keydown — split here too.
            const v = e.target.value
            if (v.includes(',')) {
              const parts = v.split(',')
              const fresh = parts.slice(0, -1).map(toTag).filter(t => t && !value.includes(t))
              if (fresh.length) onChange([...value, ...new Set(fresh)])
              setInput(parts[parts.length - 1])
            } else setInput(v)
            setHi(0)
          }}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); if (input.trim()) add(input) }}
          placeholder={value.length ? '' : placeholder}
          role="combobox"
          aria-expanded={focused && matches.length > 0}
          aria-controls={listId}
          aria-label="Tags"
          className="flex-1 min-w-[72px] h-7 bg-transparent text-sm text-ink placeholder:text-ink-3 outline-none"
        />
      </div>
      {focused && matches.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 left-0 right-0 mt-1 p-1 rounded-sm bg-surface-2 border border-line-strong shadow-3 animate-scale-in"
        >
          {matches.map((m, i) => (
            <li
              key={m}
              role="option"
              aria-selected={i === hi}
              onMouseDown={e => { e.preventDefault(); add(m) }}
              onMouseEnter={() => setHi(i)}
              className={cx('flex items-center gap-2 h-7 px-2 rounded-[6px] text-sm cursor-pointer', i === hi ? 'bg-surface-3 text-ink' : 'text-ink-2')}
            >
              <Hash size={12} className="text-ink-3" /> {m}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
