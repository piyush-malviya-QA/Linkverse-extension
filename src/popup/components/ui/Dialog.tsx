import React, { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cx } from './cx'
import { IconButton } from './Button'

interface Props {
  open: boolean
  onClose: () => void
  title?: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  /** center: modal card · sheet: bottom sheet (popup) · drawer: right panel (library) */
  variant?: 'center' | 'sheet' | 'drawer'
  size?: 'sm' | 'md' | 'lg'
  initialFocus?: React.RefObject<HTMLElement>
  bodyClassName?: string
  hideClose?: boolean
  /** Keep a constant height (tabbed content shouldn't make the panel jump). */
  fixedHeight?: boolean
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'

export function Dialog({
  open, onClose, title, description, children, footer,
  variant = 'center', size = 'md', initialFocus, bodyClassName, hideClose, fixedHeight,
}: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => {
      const target = initialFocus?.current ?? panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current
      target?.focus()
    })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
        return
      }
      if (e.key !== 'Tab' || !panel.current) return
      // Focus trap.
      const nodes = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(n => n.offsetParent !== null)
      if (!nodes.length) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [open, onClose, initialFocus])

  if (!open) return null

  const widths = { sm: 'max-w-[340px]', md: 'max-w-[420px]', lg: 'max-w-[560px]' }

  return createPortal(
    <div
      className={cx(
        'fixed inset-0 z-50 flex animate-fade-in',
        variant === 'center' && 'items-center justify-center p-4',
        variant === 'sheet' && 'items-end justify-center',
        variant === 'drawer' && 'justify-end',
      )}
    >
      <div className="absolute inset-0 bg-overlay/50 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cx(
          'relative flex flex-col bg-surface-2 border border-line-strong shadow-3 outline-none',
          variant === 'center' && cx('w-full rounded-xl max-h-[calc(100vh-32px)] animate-scale-in', widths[size], fixedHeight && 'h-[min(620px,calc(100vh-32px))]'),
          variant === 'sheet' && cx('w-full rounded-t-xl max-h-[88vh] animate-slide-up border-b-0', fixedHeight && 'h-[88vh]'),
          variant === 'drawer' && 'h-full w-full max-w-[440px] rounded-l-xl animate-slide-in-right border-r-0',
        )}
      >
        {variant === 'sheet' && <div className="mx-auto mt-2 w-9 h-1 rounded-full bg-line-strong" aria-hidden />}
        {(title || !hideClose) && (
          <div className="flex items-start gap-3 px-4 pt-3.5 pb-2">
            <div className="flex-1 min-w-0">
              {title && <h2 id={titleId} className="font-display text-lg font-semibold text-ink">{title}</h2>}
              {description && <p id={descId} className="text-xs text-ink-2 mt-0.5">{description}</p>}
            </div>
            {!hideClose && (
              <IconButton label="Close" size="sm" onClick={onClose} tooltipAlign="end" className="-mr-1.5 -mt-0.5">
                <X size={16} />
              </IconButton>
            )}
          </div>
        )}
        <div className={cx('flex-1 min-h-0 overflow-y-auto px-4 pb-4', bodyClassName)}>{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-line bg-surface-2 rounded-b-[inherit]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
