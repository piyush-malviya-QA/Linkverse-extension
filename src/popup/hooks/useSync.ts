import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../shared/supabase'
import { sendMessage } from '../lib/api'
import { useSyncAccess } from './useSyncAccess'

/** 'off': this account doesn't sync (Free, or Pro without storage consent). */
export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error' | 'off'

/**
 * Scopes the service worker to the signed-in user (or, with no user, to the
 * signed-out local store), syncs, and keeps the view live while the page is
 * open. `reload` is called whenever local data may have
 * changed (store activated, sync finished, remote change arrived).
 *
 * Sync itself is Pro-only: the worker's runSync does nothing on Free, and
 * the live Realtime channel here is only opened for an account that syncs.
 *
 * Keyed on the user id, not the session object: the session is replaced on
 * every token refresh, which would otherwise re-activate the store, re-sync
 * and rebuild the realtime channel for the same user.
 */
export function useSync(userId: string | null, authLoading: boolean, reload: () => void) {
  const [status, setStatus] = useState<SyncStatus>('idle')
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [storeReady, setStoreReady] = useState(false)
  const mounted = useRef(true)
  const reloadRef = useRef(reload)
  reloadRef.current = reload
  const access = useSyncAccess(userId)
  const allowed = !!access && access.entitled && access.consented

  useEffect(() => () => { mounted.current = false }, [])

  const syncNow = useCallback(async () => {
    setStatus('syncing')
    try {
      const resp = await sendMessage({ type: 'SYNC_NOW' })
      if (!mounted.current) return
      if (resp.type === 'SYNC_DONE' && resp.reason === 'sync-off') {
        setStatus('off')
        return
      }
      const ok = !(resp.type === 'SYNC_DONE' && !resp.ok)
      setStatus(ok ? 'synced' : 'error')
      if (ok) setLastSyncedAt(Date.now())
    } catch {
      if (mounted.current) setStatus('error')
    }
  }, [])

  // Activate the user's store (or the local one when signed out), then load
  // its data. On sign-in the worker first merges links saved while signed out.
  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    setStoreReady(false)
    ;(async () => {
      if (userId) await chrome.storage.local.set({ lv_active_user: userId })
      else await chrome.storage.local.remove('lv_active_user')
      try {
        await sendMessage({ type: 'SET_ACTIVE_USER', userId })
      } catch {
        // best-effort — CRUD handlers self-heal by reading lv_active_user
      }
      if (cancelled || !mounted.current) return
      setStoreReady(true)
      reloadRef.current()
    })()
    return () => { cancelled = true }
  }, [userId, authLoading])

  // Kick a sync once the store is active, then reload. On Free this only
  // lets the worker re-check the plan (a read); nothing is sent. Signed out
  // there is nothing to sync, so no request is made at all.
  useEffect(() => {
    if (!userId || !storeReady) return
    let cancelled = false
    ;(async () => {
      await syncNow()
      if (!cancelled && mounted.current) reloadRef.current()
    })()
    return () => { cancelled = true }
  }, [userId, storeReady, syncNow])

  // Live updates while open: the MV3 worker can't hold a Realtime socket, but
  // this page can. On a remote change, ask the worker to sync (REST), then
  // reload. RLS scopes the stream to this user.
  useEffect(() => {
    if (!userId || !allowed) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const trigger = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(async () => {
        await syncNow()
        if (mounted.current) reloadRef.current()
      }, 600)
    }
    const channel = supabase
      .channel(`sync-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'links', filter: `user_id=eq.${userId}` }, trigger)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'collections', filter: `user_id=eq.${userId}` }, trigger)
      .subscribe()
    return () => {
      if (timer) clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [userId, allowed, syncNow])

  const syncAndReload = useCallback(async () => {
    await syncNow()
    if (mounted.current) reloadRef.current()
  }, [syncNow])

  return { status: allowed ? status : 'off' as SyncStatus, lastSyncedAt, storeReady, syncNow: syncAndReload, access }
}
