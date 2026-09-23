import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CornerDownLeft, Hash, Search } from 'lucide-react'
import type { Link, Collection } from '../../types/interfaces'
import { scoreMatch } from '../state/filters'
import { Favicon } from './ui/Favicon'
import { CollectionDot } from './CollectionSelect'
import { Kbd } from './ui/Kbd'
import { cx } from './ui/cx'

export interface Command {
  id: string
  label: string
  icon: React.ReactNode
  run: () => void
  shortcut?: string
  keywords?: string
}

interface Props {
  open: boolean
  onClose: () => void
  commands: Command[]
  links: Link[]
  collections: Collection[]
  tags: string[]
  onOpenLink: (l: Link) => void
  onCollection: (id: string) => void
  onTag: (t: string) => void
}

type Row =
  | { kind: 'command'; c: Command }
  | { kind: 'collection'; c: Collection }
  | { kind: 'tag'; t: string }
  | { kind: 'link'; l: Link }

export function CommandPalette({ open, onClose, commands, links, collections, tags, onOpenLink, onCollection, onTag }: Props) {
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) { setQ(''); setHi(0); requestAnimationFrame(() => input.current?.focus()) }
  }, [open])

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase()
    const has = (text: string) => !s || text.toLowerCase().includes(s)
    const cmd = commands.filter(c => has(`${c.label} ${c.keywords ?? ''}`)).slice(0, s ? 5 : 8)
    const cols = s ? collections.filter(c => has(c.name)).slice(0, 4) : []
    const tg = s ? tags.filter(t => has(t.replace(/^#/, '')) || has(`#${t}`)).slice(0, 4) : []
    const ls = s
      ? links.map(l => ({ l, s: scoreMatch(l, s) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 8).map(x => x.l)
      : links.slice(0, 5)
    const out: [string, Row[]][] = []
    if (cmd.length) out.push(['Actions', cmd.map(c => ({ kind: 'command' as const, c }))])
    if (cols.length) out.push(['Collections', cols.map(c => ({ kind: 'collection' as const, c }))])
    if (tg.length) out.push(['Tags', tg.map(t => ({ kind: 'tag' as const, t }))])
    if (ls.length) out.push([s ? 'Links' : 'Recent links', ls.map(l => ({ kind: 'link' as const, l }))])
    return out
  }, [q, commands, collections, tags, links])

  const flat = useMemo(() => groups.flatMap(([, rows]) => rows), [groups])

  useEffect(() => { setHi(0) }, [q])
  useEffect(() => {
    list.current?.querySelector(`[data-idx="${hi}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [hi])

  if (!open) return null

  const run = (r: Row) => {
    onClose()
    if (r.kind === 'command') r.c.run()
    else if (r.kind === 'collection') onCollection(r.c.id)
    else if (r.kind === 'tag') onTag(r.t)
    else onOpenLink(r.l)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, flat.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (flat[hi]) run(flat[hi]) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
  }

  let idx = -1
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] px-3 animate-fade-in" onKeyDown={onKey}>
      <div className="absolute inset-0 bg-overlay/50 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label="Command palette" className="relative w-full max-w-[560px] rounded-xl bg-surface-2 border border-line-strong shadow-3 overflow-hidden animate-scale-in">
        <div className="flex items-center gap-2.5 px-4 h-12 border-b border-line">
          <Search size={16} className="text-ink-3" />
          <input
            ref={input}
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search links, jump to a collection, or run a command…"
            className="flex-1 bg-transparent text-base text-ink placeholder:text-ink-3 outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="lv-cmdk-list"
            aria-activedescendant={flat[hi] ? `lv-cmdk-${hi}` : undefined}
          />
          <Kbd>Esc</Kbd>
        </div>
        <div ref={list} id="lv-cmdk-list" role="listbox" className="max-h-[min(420px,60vh)] overflow-y-auto p-1.5">
          {flat.length === 0 && <p className="px-3 py-8 text-center text-sm text-ink-3">No results for “{q}”</p>}
          {groups.map(([title, rows]) => (
            <div key={title} className="mb-1">
              <div className="px-2.5 pt-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-ink-3">{title}</div>
              {rows.map(r => {
                idx++
                const i = idx
                const active = i === hi
                return (
                  <div
                    key={r.kind + (r.kind === 'command' ? r.c.id : r.kind === 'collection' ? r.c.id : r.kind === 'tag' ? r.t : r.l.id)}
                    id={`lv-cmdk-${i}`}
                    data-idx={i}
                    role="option"
                    aria-selected={active}
                    onMouseMove={() => setHi(i)}
                    onClick={() => run(r)}
                    className={cx('flex items-center gap-3 h-10 px-2.5 rounded-md cursor-pointer', active ? 'bg-surface-3' : '')}
                  >
                    <span className={cx('w-6 h-6 flex items-center justify-center shrink-0', active ? 'text-accent-bright' : 'text-ink-2')}>
                      {r.kind === 'command' ? r.c.icon
                        : r.kind === 'collection' ? <CollectionDot color={r.c.color} />
                          : r.kind === 'tag' ? <Hash size={14} />
                            : <Favicon domain={r.l.domain} favicon={r.l.favicon} size={20} mode="icon" />}
                    </span>
                    <span className="flex-1 min-w-0 truncate text-sm text-ink">
                      {r.kind === 'command' ? r.c.label : r.kind === 'collection' ? r.c.name : r.kind === 'tag' ? r.t : r.l.title}
                    </span>
                    {r.kind === 'link' && <span className="text-2xs text-ink-3 truncate max-w-[30%]">{r.l.domain}</span>}
                    {r.kind === 'command' && r.c.shortcut && !active && <Kbd>{r.c.shortcut}</Kbd>}
                    {active && <CornerDownLeft size={14} className="text-ink-3" />}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
