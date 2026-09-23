import React, { useCallback, useEffect, useState } from 'react'
import { CreditCard, LogOut, MonitorSmartphone, Sparkles } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../../../shared/supabase'
import { openGetPro } from '../../../shared/paddle'
import { SUBSCRIPTION_STORAGE_KEY } from '../../../shared/supabaseConfig'
import { Avatar } from '../ui/Avatar'
import { Button } from '../ui/Button'
import { Skeleton } from '../ui/Skeleton'
import { displayName } from '../AccountMenu'
import { relativeTime } from '../../lib/format'

const PRO_STATUSES = new Set(['active', 'trialing'])

// One row returned by the public.get_account_sessions() RPC: an active GoTrue
// session for the signed-in user (scoped by auth.uid()).
interface SessionRow {
  id: string
  created_at: string | null
  updated_at: string | null
  not_after: string | null
  user_agent: string | null
  ip: string | null
  aal: string | null
}

// Best-effort friendly label from a session user-agent string.
function describeDevice(ua: string | null): string {
  if (!ua) return 'Unknown device'
  if (/expo|okhttp|linkverse|react-native|darwin|cfnetwork/i.test(ua)) {
    if (/android/i.test(ua)) return 'Linkverse app · Android'
    if (/iphone|ios|darwin|cfnetwork/i.test(ua)) return 'Linkverse app · iOS'
    return 'Linkverse mobile app'
  }
  const browser =
    /edg/i.test(ua) ? 'Edge'
    : /chrome|crios/i.test(ua) ? 'Chrome'
    : /firefox|fxios/i.test(ua) ? 'Firefox'
    : /safari/i.test(ua) ? 'Safari'
    : 'Browser'
  const os =
    /windows/i.test(ua) ? 'Windows'
    : /mac os|macintosh/i.test(ua) ? 'macOS'
    : /android/i.test(ua) ? 'Android'
    : /iphone|ipad|ios/i.test(ua) ? 'iOS'
    : /linux/i.test(ua) ? 'Linux'
    : ''
  return os ? `${browser} · ${os}` : browser
}

// The JWT's `session_id` claim identifies "this device", which can't be revoked here.
function currentSessionId(accessToken: string | undefined): string | null {
  if (!accessToken) return null
  try {
    const payload = accessToken.split('.')[1]
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return (json.session_id as string) ?? null
  } catch {
    return null
  }
}

export function AccountSettings({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const name = displayName(user)
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [thisSessionId, setThisSessionId] = useState<string | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [proBusy, setProBusy] = useState(false)
  const [proError, setProError] = useState<string | null>(null)
  const [isPro, setIsPro] = useState(false)

  useEffect(() => {
    chrome.storage.local.get(SUBSCRIPTION_STORAGE_KEY).then((res) => {
      const status = res[SUBSCRIPTION_STORAGE_KEY] as string | null | undefined
      setIsPro(!!status && PRO_STATUSES.has(status))
    })
    const listener = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area !== 'local' || !(SUBSCRIPTION_STORAGE_KEY in changes)) return
      const status = changes[SUBSCRIPTION_STORAGE_KEY].newValue as string | null | undefined
      setIsPro(!!status && PRO_STATUSES.has(status))
    }
    chrome.storage.onChanged.addListener(listener)
    return () => chrome.storage.onChanged.removeListener(listener)
  }, [])

  const load = useCallback(async () => {
    setPhase('loading')
    const { data: sessionData } = await supabase.auth.getSession()
    setThisSessionId(currentSessionId(sessionData.session?.access_token))
    const { data, error } = await supabase.rpc('get_account_sessions')
    if (error) { setPhase('error'); return }
    setSessions((data ?? []) as SessionRow[])
    setPhase('ready')
  }, [])

  useEffect(() => { load() }, [load])

  const revoke = useCallback(async (id: string) => {
    setRevokingId(id)
    const { error } = await supabase.rpc('revoke_account_session', { p_session_id: id })
    setRevokingId(null)
    if (!error) setSessions(prev => prev.filter(s => s.id !== id))
  }, [])

  const getPro = useCallback(async () => {
    setProBusy(true)
    setProError(null)
    const result = await openGetPro()
    if (result.status === 'error') setProError(result.message)
    setProBusy(false)
  }, [])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3 p-3 rounded-md bg-surface border border-line">
        <Avatar name={name} size={44} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-ink truncate flex items-center gap-1.5">
            {name}
            {isPro && <span className="inline-flex items-center gap-0.5 h-[18px] px-1.5 rounded-full bg-accent-gradient text-on-accent text-[10px] font-bold">PRO</span>}
          </p>
          {user.email && <p className="text-xs text-ink-3 truncate">{user.email}</p>}
        </div>
      </div>

      <section>
        <h3 className="text-2xs font-semibold uppercase tracking-wider text-ink-3 mb-2">Plan</h3>
        {isPro ? (
          <div className="flex items-center gap-2.5 p-3 rounded-md border border-accent/30 bg-accent/10 text-sm text-ink">
            <Sparkles size={16} className="text-accent-bright" /> Linkverse Pro is active
          </div>
        ) : (
          <div className="p-3 rounded-md border border-line bg-surface">
            <p className="text-sm text-ink font-medium">Upgrade to Pro</p>
            <p className="text-2xs text-ink-3 mt-0.5 mb-3">Opens checkout on the website, signed in as this account.</p>
            <Button icon={<CreditCard size={14} />} loading={proBusy} onClick={getPro} block>Get Pro</Button>
            {proError && <p className="text-2xs text-danger mt-2">{proError}</p>}
          </div>
        )}
      </section>

      <section>
        <h3 className="text-2xs font-semibold uppercase tracking-wider text-ink-3 mb-2">Signed-in devices</h3>
        {phase === 'loading' && <div className="flex flex-col gap-2"><Skeleton className="h-12 !rounded-md" /><Skeleton className="h-12 !rounded-md" /></div>}
        {phase === 'error' && <p className="text-xs text-ink-3">Couldn’t load sessions. <button className="text-accent-bright hover:underline" onClick={load}>Retry</button></p>}
        {phase === 'ready' && sessions.length === 0 && <p className="text-xs text-ink-3">No active sessions found.</p>}
        {phase === 'ready' && sessions.length > 0 && (
          <ul className="flex flex-col rounded-md border border-line bg-surface overflow-hidden">
            {sessions.map(s => {
              const isCurrent = thisSessionId != null && s.id === thisSessionId
              return (
                <li key={s.id} className="flex items-center gap-3 px-3 py-2.5 border-b border-line last:border-0">
                  <MonitorSmartphone size={16} className="text-ink-3 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-ink truncate flex items-center gap-1.5">
                      {describeDevice(s.user_agent)}
                      {isCurrent && <span className="text-[10px] font-semibold text-accent-bright bg-accent/15 px-1.5 py-0.5 rounded-full">This device</span>}
                    </p>
                    <p className="text-2xs text-ink-3 truncate">
                      {s.ip ? `${s.ip} · ` : ''}active {relativeTime(s.updated_at) || relativeTime(s.created_at)}
                    </p>
                  </div>
                  {!isCurrent && (
                    <Button size="sm" variant="danger-ghost" loading={revokingId === s.id} onClick={() => revoke(s.id)}>Sign out</Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <Button variant="secondary" icon={<LogOut size={14} />} onClick={onSignOut} className="!text-danger">
        Sign out of this browser
      </Button>
    </div>
  )
}
