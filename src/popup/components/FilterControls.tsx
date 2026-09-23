import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpDown, ChevronLeft, ChevronRight, Globe, Hash, ListFilter, Plus, TriangleAlert } from 'lucide-react'
import type { Collection } from '../../types/interfaces'
import { Popover, MenuItem, MenuLabel } from './ui/Popover'
import { IconButton } from './ui/Button'
import { Chip } from './ui/Chip'
import { cx } from './ui/cx'
import {
  type Filters, type SortKey, SORT_LABELS, UNCATEGORIZED, activeFilterCount,
} from '../state/filters'

interface FilterProps {
  filters: Filters
  onChange: (patch: Partial<Filters>) => void
  tags: [string, number][]
  domains: [string, number][]
  deadCount: number
}

/** Tags / domain / broken-links filter popover. */
export function FilterMenu({ filters, onChange, tags, domains, deadCount }: FilterProps) {
  const [q, setQ] = useState('')
  const count = activeFilterCount(filters) - (filters.collectionId ? 1 : 0) + (filters.view === 'dead' ? 1 : 0)
  const shownTags = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^#/, '')
    return (s ? tags.filter(([t]) => t.includes(s)) : tags).slice(0, 40)
  }, [q, tags])

  const toggleTag = (t: string) =>
    onChange({ tags: filters.tags.includes(t) ? filters.tags.filter(x => x !== t) : [...filters.tags, t] })

  return (
    <Popover
      align="end"
      width={260}
      role="dialog"
      trigger={p => (
        <IconButton {...p} label="Filter" active={count > 0} tooltipAlign="end" className="relative">
          <ListFilter size={16} />
          {count > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-accent text-on-accent text-[9px] font-bold flex items-center justify-center tabular-nums">
              {count}
            </span>
          )}
        </IconButton>
      )}
    >
      {() => (
        <div className="flex flex-col">
          <div className="flex items-center justify-between px-2 pt-1.5 pb-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-ink-3">Tags</span>
            {(count > 0) && (
              <button type="button" onClick={() => onChange({ tags: [], domain: null, view: filters.view === 'dead' ? 'all' : filters.view })} className="text-2xs font-semibold text-accent-bright hover:underline">
                Reset
              </button>
            )}
          </div>
          {tags.length > 8 && (
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Filter tags…"
              aria-label="Filter tags"
              className="mx-1 mb-1 h-7 px-2 rounded-[6px] bg-surface-3 text-xs text-ink placeholder:text-ink-3 outline-none"
            />
          )}
          {tags.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-ink-3">No tags yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1 px-1 pb-1 max-h-[140px] overflow-y-auto">
              {shownTags.map(([t, n]) => (
                <Chip key={t} size="sm" selected={filters.tags.includes(t)} onClick={() => toggleTag(t)} count={n} icon={<Hash size={10} />}>
                  {t}
                </Chip>
              ))}
            </div>
          )}
          {domains.length > 0 && (
            <>
              <MenuLabel>Site</MenuLabel>
              <div className="max-h-[132px] overflow-y-auto">
                {domains.slice(0, 12).map(([d, n]) => (
                  <MenuItem
                    key={d}
                    icon={<Globe size={13} />}
                    checked={filters.domain === d}
                    trailing={<span className="text-2xs text-ink-3 tabular-nums">{n}</span>}
                    onSelect={() => onChange({ domain: filters.domain === d ? null : d })}
                  >
                    {d}
                  </MenuItem>
                ))}
              </div>
            </>
          )}
          <MenuLabel>Health</MenuLabel>
          <MenuItem
            icon={<TriangleAlert size={13} />}
            checked={filters.view === 'dead'}
            trailing={<span className="text-2xs text-ink-3 tabular-nums">{deadCount}</span>}
            onSelect={() => onChange({ view: filters.view === 'dead' ? 'all' : 'dead' })}
          >
            Broken links only
          </MenuItem>
        </div>
      )}
    </Popover>
  )
}

export function SortMenu({ value, onChange, tooltipAlign = 'end' }: { value: SortKey; onChange: (s: SortKey) => void; tooltipAlign?: 'center' | 'end' }) {
  return (
    <Popover
      align="end"
      width={180}
      trigger={p => (
        <IconButton {...p} label={`Sort: ${SORT_LABELS[value]}`} active={value !== 'newest'} tooltipAlign={tooltipAlign}>
          <ArrowUpDown size={15} />
        </IconButton>
      )}
    >
      {close => (
        <>
          <MenuLabel>Sort by</MenuLabel>
          {(Object.keys(SORT_LABELS) as SortKey[]).map(k => (
            <MenuItem key={k} checked={value === k} onSelect={() => { onChange(k); close() }}>{SORT_LABELS[k]}</MenuItem>
          ))}
        </>
      )}
    </Popover>
  )
}

interface RailProps {
  collections: Collection[]
  counts: Map<string, number>
  value: string | null
  onChange: (id: string | null) => void
  onCreate: () => void
  total: number
}

/**
 * Horizontally scrolling collection chips. Works with every input: trackpad
 * swipe (native), mouse wheel (vertical → sideways, line- or pixel-based),
 * click-and-drag, edge arrow buttons, and keeps the selected chip in view.
 */
export function CollectionRail({ collections, counts, value, onChange, onCreate, total }: RailProps) {
  const uncategorized = counts.get(UNCATEGORIZED) ?? 0
  const rail = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const drag = useRef<{ x: number; start: number; moved: boolean } | null>(null)

  const measure = useCallback(() => {
    const el = rail.current
    if (!el) return
    const left = el.scrollLeft > 2
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setEdges(e => (e.left === left && e.right === right ? e : { left, right }))
  }, [])

  useEffect(() => {
    const el = rail.current
    if (!el) return
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    // Native, non-passive listener so a vertical wheel over the rail scrolls
    // it sideways instead of the page. deltaMode 1 = lines (many mice/OSes).
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return // trackpad swipe: native
      if (el.scrollWidth <= el.clientWidth) return
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? el.clientWidth : 1
      const before = el.scrollLeft
      el.scrollLeft += e.deltaY * unit
      if (el.scrollLeft !== before) e.preventDefault()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => { ro.disconnect(); el.removeEventListener('wheel', onWheel) }
  }, [measure, collections.length])

  // Keep the active chip visible (e.g. picked from ⌘K or the sidebar).
  useEffect(() => {
    rail.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }, [value])

  const page = (dir: 1 | -1) => {
    const el = rail.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: 'smooth' })
  }

  // Click-and-drag to scroll (mouse only; touch scrolls natively).
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !rail.current) return
    drag.current = { x: e.clientX, start: rail.current.scrollLeft, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || !rail.current) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) < 5) return
    if (!d.moved) { d.moved = true; rail.current.setPointerCapture(e.pointerId) }
    rail.current.scrollLeft = d.start - dx
  }
  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current
    if (d?.moved) rail.current?.releasePointerCapture(e.pointerId)
    // Leave the flag set for the click that follows a drag, then clear it.
    setTimeout(() => { drag.current = null }, 0)
  }
  const swallowClickAfterDrag = (e: React.MouseEvent) => {
    if (drag.current?.moved) { e.preventDefault(); e.stopPropagation() }
  }

  const arrow = (dir: 1 | -1) => (
    <div
      className={cx(
        'absolute inset-y-0 z-10 flex items-center transition-opacity duration-fast',
        dir === -1 ? 'left-0 pl-1.5 pr-5 bg-gradient-to-r' : 'right-0 pr-1.5 pl-5 bg-gradient-to-l',
        'from-bg via-bg/90 to-transparent',
        (dir === -1 ? edges.left : edges.right) ? 'opacity-100' : 'opacity-0 pointer-events-none',
      )}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={dir === -1 ? 'Scroll collections left' : 'Scroll collections right'}
        onClick={() => page(dir)}
        className="w-6 h-6 rounded-full bg-surface border border-line-strong shadow-2 text-ink-2 hover:text-ink flex items-center justify-center"
      >
        {dir === -1 ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
      </button>
    </div>
  )

  return (
    <div className="relative">
      {arrow(-1)}
      <div
        ref={rail}
        onScroll={measure}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={swallowClickAfterDrag}
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 py-0.5 select-none"
        role="toolbar"
        aria-label="Collections"
      >
        <Chip selected={value === null} onClick={() => onChange(null)} count={total}>All</Chip>
        {collections.map(c => (
          <Chip
            key={c.id}
            selected={value === c.id}
            onClick={() => onChange(value === c.id ? null : c.id)}
            color={c.color || 'rgb(var(--ink-3))'}
            count={counts.get(c.id) ?? 0}
          >
            {c.name}
          </Chip>
        ))}
        {uncategorized > 0 && collections.length > 0 && (
          <Chip selected={value === UNCATEGORIZED} onClick={() => onChange(value === UNCATEGORIZED ? null : UNCATEGORIZED)} count={uncategorized}>
            Unsorted
          </Chip>
        )}
        <button
          type="button"
          onClick={onCreate}
          aria-label="New collection"
          title="New collection"
          className="shrink-0 w-7 h-7 rounded-full border border-dashed border-line-strong text-ink-3 hover:text-accent-bright hover:border-accent/50 flex items-center justify-center transition-colors"
        >
          <Plus size={14} />
        </button>
        <span className="w-1.5 shrink-0" aria-hidden />
      </div>
      {arrow(1)}
    </div>
  )
}

export function ActiveFilterChips({ filters, onChange }: { filters: Filters; onChange: (p: Partial<Filters>) => void }) {
  if (!filters.tags.length && !filters.domain && filters.view !== 'dead') return null
  return (
    <div className="flex flex-wrap items-center gap-1 px-3 animate-fade-in">
      {filters.view === 'dead' && (
        <Chip size="sm" selected icon={<TriangleAlert size={10} />} onRemove={() => onChange({ view: 'all' })}>Broken</Chip>
      )}
      {filters.domain && (
        <Chip size="sm" selected icon={<Globe size={10} />} onRemove={() => onChange({ domain: null })}>{filters.domain}</Chip>
      )}
      {filters.tags.map(t => (
        <Chip key={t} size="sm" selected icon={<Hash size={10} />} onRemove={() => onChange({ tags: filters.tags.filter(x => x !== t) })}>{t}</Chip>
      ))}
      <button type="button" onClick={() => onChange({ tags: [], domain: null, view: filters.view === 'dead' ? 'all' : filters.view })} className="text-2xs font-semibold text-ink-3 hover:text-ink px-1">
        Clear
      </button>
    </div>
  )
}

