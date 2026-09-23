import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { cx } from './cx'

type Tone = 'success' | 'error' | 'info'

export interface ToastOptions {
  message: string
  tone?: Tone
  action?: { label: string; onClick: () => void }
  duration?: number
}

interface ToastItem extends Required<Pick<ToastOptions, 'message' | 'tone' | 'duration'>> {
  id: number
  action?: ToastOptions['action']
}

const Ctx = createContext<(t: ToastOptions) => void>(() => {})

export const useToast = () => useContext(Ctx)

let nextId = 1

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: number) => setItems(xs => xs.filter(x => x.id !== id)), [])

  const push = useCallback((t: ToastOptions) => {
    const item: ToastItem = {
      id: nextId++,
      message: t.message,
      tone: t.tone ?? 'success',
      duration: t.duration ?? (t.action ? 5000 : 2600),
      action: t.action,
    }
    // Keep at most 3; newest at the bottom.
    setItems(xs => [...xs.slice(-2), item])
  }, [])

  return (
    <Ctx.Provider value={push}>
      {children}
      <div
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[70] flex flex-col gap-2 w-[calc(100%-24px)] max-w-[380px] pointer-events-none"
        role="region"
        aria-label="Notifications"
      >
        {items.map(t => <ToastView key={t.id} item={t} onDismiss={() => dismiss(t.id)} />)}
      </div>
    </Ctx.Provider>
  )
}

const ICON = { success: CheckCircle2, error: AlertCircle, info: Info }

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const [paused, setPaused] = useState(false)
  const remaining = useRef(item.duration)
  const started = useRef(Date.now())

  useEffect(() => {
    if (paused) return
    started.current = Date.now()
    const t = setTimeout(onDismiss, remaining.current)
    return () => {
      clearTimeout(t)
      remaining.current -= Date.now() - started.current
    }
  }, [paused, onDismiss])

  const Icon = ICON[item.tone]
  return (
    <div
      role={item.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="pointer-events-auto relative overflow-hidden flex items-center gap-2.5 pl-3 pr-1.5 h-11 rounded-md bg-ink text-bg shadow-3 animate-slide-up"
    >
      <Icon
        size={16}
        className={cx('shrink-0', item.tone === 'success' ? 'text-inverse-ok' : item.tone === 'error' ? 'text-inverse-danger' : 'text-inverse-accent')}
      />
      <span className="flex-1 min-w-0 truncate text-sm font-medium">{item.message}</span>
      {item.action && (
        <button
          type="button"
          onClick={() => { item.action!.onClick(); onDismiss() }}
          className="h-7 px-2.5 rounded-sm text-xs font-semibold text-inverse-accent hover:bg-bg/10"
        >
          {item.action.label}
        </button>
      )}
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="w-7 h-7 inline-flex items-center justify-center rounded-sm text-bg/60 hover:text-bg hover:bg-bg/10">
        <X size={14} />
      </button>
      <span
        aria-hidden
        className="absolute left-0 bottom-0 h-0.5 bg-inverse-accent/70 origin-left"
        style={{ width: '100%', animation: `toast-progress ${item.duration}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }}
      />
    </div>
  )
}
