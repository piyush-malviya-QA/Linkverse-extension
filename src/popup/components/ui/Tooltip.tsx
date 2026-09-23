import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { Kbd } from './Kbd'

interface Props {
  label: string
  side?: 'top' | 'bottom' | 'left' | 'right'
  align?: 'start' | 'center' | 'end'
  shortcut?: string
  children: React.ReactElement
}

const GAP = 6
const EDGE = 6
const DELAY = 350

/**
 * Tooltip rendered in a portal with fixed positioning, so ancestors with
 * overflow:hidden (cards, virtualised rows, scrolling dialogs) can't clip it.
 * Shows on hover (after a short delay) and on keyboard focus; flips to the
 * opposite side and clamps to the viewport when there's no room. The child
 * keeps its own aria-label, so the bubble itself is aria-hidden.
 */
export function Tooltip({ label, side = 'bottom', align = 'center', shortcut, children }: Props) {
  const anchor = useRef<HTMLSpanElement>(null)
  const bubble = useRef<HTMLSpanElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  const show = useCallback((immediate: boolean) => {
    if (timer.current) clearTimeout(timer.current)
    if (immediate) setOpen(true)
    else timer.current = setTimeout(() => setOpen(true), DELAY)
  }, [])
  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    setOpen(false)
    setPos(null)
  }, [])

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  // Hide on scroll/resize (the anchor moves) and when the anchor is clicked.
  useEffect(() => {
    if (!open) return
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [open, hide])

  useLayoutEffect(() => {
    if (!open || !anchor.current || !bubble.current) return
    const a = anchor.current.getBoundingClientRect()
    const b = bubble.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight

    let s = side
    if (s === 'bottom' && a.bottom + GAP + b.height > vh - EDGE) s = 'top'
    else if (s === 'top' && a.top - GAP - b.height < EDGE) s = 'bottom'
    else if (s === 'right' && a.right + GAP + b.width > vw - EDGE) s = 'left'
    else if (s === 'left' && a.left - GAP - b.width < EDGE) s = 'right'

    let top: number
    let left: number
    if (s === 'top' || s === 'bottom') {
      top = s === 'bottom' ? a.bottom + GAP : a.top - GAP - b.height
      left = align === 'start' ? a.left : align === 'end' ? a.right - b.width : a.left + a.width / 2 - b.width / 2
    } else {
      left = s === 'right' ? a.right + GAP : a.left - GAP - b.width
      top = a.top + a.height / 2 - b.height / 2
    }
    left = Math.max(EDGE, Math.min(left, vw - b.width - EDGE))
    top = Math.max(EDGE, Math.min(top, vh - b.height - EDGE))
    setPos({ top, left })
  }, [open, side, align, label])

  return (
    <span
      ref={anchor}
      className="inline-flex"
      onMouseEnter={() => show(false)}
      onMouseLeave={hide}
      onMouseDown={hide}
      onFocus={e => { if ((e.target as HTMLElement).matches(':focus-visible')) show(true) }}
      onBlur={hide}
    >
      {children}
      {open && createPortal(
        <span
          ref={bubble}
          aria-hidden
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
          className={cx(
            'fixed z-[80] pointer-events-none whitespace-nowrap',
            'flex items-center gap-1.5 px-2 py-1 rounded-sm text-2xs font-medium',
            'bg-ink text-bg shadow-2',
            pos ? 'animate-fade-in' : 'opacity-0',
          )}
        >
          {label}
          {shortcut && <Kbd tone="inverse">{shortcut}</Kbd>}
        </span>,
        document.body,
      )}
    </span>
  )
}
