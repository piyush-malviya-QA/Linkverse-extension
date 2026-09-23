import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'

interface PopoverProps {
  trigger: (props: { ref: React.Ref<HTMLButtonElement>; onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'menu' | 'dialog' }) => React.ReactNode
  children: (close: () => void) => React.ReactNode
  align?: 'start' | 'end'
  side?: 'bottom' | 'top'
  width?: number
  role?: 'menu' | 'dialog'
  className?: string
  onOpenChange?: (open: boolean) => void
}

/** Anchored floating panel, portalled to body and flipped/clamped to stay in
 * the viewport (the 400px popup has little room). Closes on outside click,
 * Escape, or scroll of an ancestor. */
export function Popover({ trigger, children, align = 'start', side = 'bottom', width = 220, role = 'menu', className, onOpenChange }: PopoverProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number; origin: string; maxHeight: number } | null>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  const set = useCallback((v: boolean) => { setOpen(v); onOpenChange?.(v) }, [onOpenChange])
  const close = useCallback(() => { set(false); anchor.current?.focus() }, [set])

  useLayoutEffect(() => {
    if (!open || !anchor.current) return
    const place = () => {
      const r = anchor.current!.getBoundingClientRect()
      const h = panel.current?.scrollHeight ?? 0
      const vw = window.innerWidth
      const vh = window.innerHeight
      let left = align === 'end' ? r.right - width : r.left
      left = Math.max(8, Math.min(left, vw - width - 8))
      const below = vh - r.bottom - 14
      const above = r.top - 14
      // Preferred side if it fits, else the other, else whichever is roomier
      // with the panel capped to that space (the popup is only 600px tall).
      let down = side === 'bottom'
      if (down && h > below && (h <= above || above > below)) down = false
      else if (!down && h > above && (h <= below || below > above)) down = true
      const maxHeight = Math.max(120, Math.min(420, down ? below : above))
      const shown = Math.min(h, maxHeight)
      const top = down ? r.bottom + 6 : r.top - shown - 6
      setPos({ top, left, maxHeight, origin: `${align === 'end' ? 'right' : 'left'} ${down ? 'top' : 'bottom'}` })
    }
    place()
    const raf = requestAnimationFrame(place) // re-measure once content height is known
    return () => cancelAnimationFrame(raf)
  }, [open, align, side, width])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return
      set(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close() }
    }
    const onScroll = (e: Event) => { if (!panel.current?.contains(e.target as Node)) set(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', close)
    // Focus the first item for keyboard users.
    requestAnimationFrame(() => {
      panel.current?.querySelector<HTMLElement>('[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],input,button')?.focus()
    })
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', close)
    }
  }, [open, close, set])

  const onPanelKey = (e: React.KeyboardEvent) => {
    if (role !== 'menu' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])') ?? [])]
    if (!items.length) return
    e.preventDefault()
    const i = items.indexOf(document.activeElement as HTMLElement)
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length
    items[next].focus()
  }

  return (
    <>
      {trigger({ ref: anchor, onClick: () => set(!open), 'aria-expanded': open, 'aria-haspopup': role })}
      {open && createPortal(
        <div
          ref={panel}
          role={role}
          onKeyDown={onPanelKey}
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width, maxHeight: pos?.maxHeight, transformOrigin: pos?.origin }}
          className={cx(
            'fixed z-[60] p-1 rounded-md bg-surface-2 border border-line-strong shadow-3 animate-scale-in',
            'overflow-y-auto',
            className,
          )}
        >
          {children(close)}
        </div>,
        document.body,
      )}
    </>
  )
}

interface ItemProps {
  icon?: React.ReactNode
  children: React.ReactNode
  onSelect: () => void
  shortcut?: string
  tone?: 'default' | 'danger'
  checked?: boolean
  disabled?: boolean
  trailing?: React.ReactNode
}

export function MenuItem({ icon, children, onSelect, shortcut, tone = 'default', checked, disabled, trailing }: ItemProps) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={onSelect}
      className={cx(
        'w-full flex items-center gap-2.5 h-8 px-2 rounded-[6px] text-sm text-left outline-none',
        'transition-colors duration-fast',
        tone === 'danger'
          ? 'text-danger hover:bg-danger/10 focus-visible:bg-danger/10'
          : 'text-ink hover:bg-surface-3 focus-visible:bg-surface-3',
        disabled && 'opacity-40',
      )}
    >
      <span className={cx('w-4 h-4 inline-flex items-center justify-center shrink-0', tone === 'danger' ? '' : 'text-ink-2')}>
        {icon}
      </span>
      <span className="flex-1 min-w-0 truncate">{children}</span>
      {trailing}
      {checked && <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" aria-hidden />}
      {shortcut && <span className="text-2xs text-ink-3 tabular-nums">{shortcut}</span>}
    </button>
  )
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-2 pt-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-ink-3">{children}</div>
}

export function MenuSeparator() {
  return <div className="my-1 h-px bg-line" role="separator" />
}
