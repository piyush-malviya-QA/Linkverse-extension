import React, { useEffect, useState } from 'react'
import { Cloud, CloudAlert, RefreshCw } from 'lucide-react'
import type { SyncStatus } from '../hooks/useSync'
import { IconButton } from './ui/Button'
import { relativeTime } from '../lib/format'
import { cx } from './ui/cx'

export function SyncIndicator({ status, lastSyncedAt, onSync, tooltipAlign = 'center' }: {
  status: SyncStatus
  lastSyncedAt: number | null
  onSync: () => void
  tooltipAlign?: 'start' | 'center' | 'end'
}) {
  // Re-render every 30s so "synced 2m ago" stays honest.
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick(n => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  // Sync is Pro-only: nothing to show on Free.
  if (status === 'off') return null

  const label =
    status === 'syncing' ? 'Syncing…'
      : status === 'error' ? 'Sync failed — click to retry'
        : lastSyncedAt ? `Synced ${relativeTime(new Date(lastSyncedAt).toISOString())} · click to sync`
          : 'Sync now'

  return (
    <IconButton label={label} onClick={onSync} disabled={status === 'syncing'} tooltipAlign={tooltipAlign} className="relative">
      {status === 'syncing' ? (
        <RefreshCw size={15} className="animate-spin text-accent-bright" />
      ) : status === 'error' ? (
        <CloudAlert size={16} className="text-danger" />
      ) : (
        <Cloud size={16} />
      )}
      <span
        aria-hidden
        className={cx(
          'absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full ring-2 ring-bg transition-colors',
          status === 'synced' ? 'bg-ok' : status === 'error' ? 'bg-danger' : status === 'syncing' ? 'bg-accent' : 'bg-ink-3',
        )}
      />
    </IconButton>
  )
}
