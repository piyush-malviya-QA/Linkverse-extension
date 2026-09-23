import React, { useMemo, useState } from 'react'
import { Check, ChevronDown, FolderPlus, Inbox } from 'lucide-react'
import type { Collection } from '../../types/interfaces'
import { Popover } from './ui/Popover'
import { cx } from './ui/cx'

interface Props {
  collections: Collection[]
  value: string | null
  onChange: (id: string | null) => void
  onCreate: (name: string) => Promise<Collection>
  className?: string
  align?: 'start' | 'end'
}

export function CollectionDot({ color, className }: { color?: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('w-2.5 h-2.5 rounded-[4px] shrink-0', !color && 'bg-ink-3/50', className)}
      style={color ? { background: color } : undefined}
    />
  )
}

/** Searchable collection picker; typing a new name offers "Create". */
export function CollectionSelect({ collections, value, onChange, onCreate, className, align = 'start' }: Props) {
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const current = collections.find(c => c.id === value)

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? collections.filter(c => c.name.toLowerCase().includes(s)) : collections
  }, [q, collections])
  const exact = collections.some(c => c.name.toLowerCase() === q.trim().toLowerCase())

  return (
    <Popover
      align={align}
      width={248}
      role="dialog"
      onOpenChange={o => { if (!o) setQ('') }}
      trigger={p => (
        <button
          {...p}
          type="button"
          className={cx(
            'flex items-center gap-2 h-9 px-2.5 w-full rounded-sm border border-line bg-surface text-sm text-left',
            'hover:border-line-strong transition-colors duration-fast',
            className,
          )}
        >
          {current ? <CollectionDot color={current.color} /> : <Inbox size={14} className="text-ink-3" />}
          <span className={cx('flex-1 truncate', current ? 'text-ink' : 'text-ink-3')}>
            {current?.name ?? 'No collection'}
          </span>
          <ChevronDown size={14} className="text-ink-3" />
        </button>
      )}
    >
      {close => {
        const create = async () => {
          const name = q.trim()
          if (!name || busy) return
          setBusy(true)
          try {
            const col = await onCreate(name)
            onChange(col.id)
            close()
          } finally {
            setBusy(false)
          }
        }
        return (
          <div className="flex flex-col">
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (filtered.length === 1 && !(!exact && q.trim())) { onChange(filtered[0].id); close() }
                  else if (q.trim() && !exact) create()
                  else if (filtered[0]) { onChange(filtered[0].id); close() }
                }
              }}
              placeholder="Find or create…"
              aria-label="Find or create collection"
              className="h-8 px-2 mb-1 rounded-[6px] bg-surface-3 text-sm text-ink placeholder:text-ink-3 outline-none"
            />
            <div className="flex flex-col max-h-[220px] overflow-y-auto">
              {!q && (
                <Option selected={!value} onClick={() => { onChange(null); close() }}>
                  <Inbox size={14} className="text-ink-3" /> No collection
                </Option>
              )}
              {filtered.map(c => (
                <Option key={c.id} selected={c.id === value} onClick={() => { onChange(c.id); close() }}>
                  <CollectionDot color={c.color} /> <span className="truncate">{c.name}</span>
                </Option>
              ))}
            </div>
            {q.trim() && !exact && (
              <button
                type="button"
                onClick={create}
                disabled={busy}
                className="mt-1 flex items-center gap-2 h-8 px-2 rounded-[6px] text-sm text-accent-bright hover:bg-accent/10 disabled:opacity-50"
              >
                <FolderPlus size={14} /> Create “{q.trim()}”
              </button>
            )}
          </div>
        )
      }}
    </Popover>
  )
}

function Option({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className="flex items-center gap-2 h-8 px-2 rounded-[6px] text-sm text-ink hover:bg-surface-3 focus-visible:bg-surface-3 outline-none text-left"
    >
      {children}
      <span className="flex-1" />
      {selected && <Check size={14} className="text-accent-bright" />}
    </button>
  )
}
