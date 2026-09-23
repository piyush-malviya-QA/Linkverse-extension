import React, { useEffect, useState, useCallback } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../../shared/supabase'
import { openGetPro } from '../../shared/paddle'
import { SUBSCRIPTION_STORAGE_KEY } from '../../shared/supabaseConfig'
import { Icon } from './Icon'

const PRO_STATUSES = new Set(['active', 'trialing'])

interface Props {
  user: User
  onSignOut: () => void
  onClose: () => void
}

// One row returned by the public.get_account_sessions() RPC. Each row is an
// active GoTrue auth session for the signed-in user (scoped by auth.uid()).
interface SessionRow {
  id: string
  created_at: string | null
  updated_at: string | null
  not_after: string | null
  user_agent: string | null
  ip: string | null
  aal: string | null
}

function displayName(user: User): string {
  const meta = user.user_metadata as { full_name?: string; name?: string } | undefined
  return meta?.full_name || meta?.name || (user.email ? user.email.split('@')[0] : 'Account')
}

function relativeTime(iso: string | null): string {
  if (!iso) return ''
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const diff = Date.now() - then
  const mins = Math.round(diff / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.round(hrs / 24)
  if (days < 30) return `${days}d ago`
  return new Date(iso).toLocaleDateString()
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

// Pull the current session id from the JWT's `session_id` claim so we can flag
// "this device" and prevent the user from revoking the session they're using.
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

export function ProfilePanel({ user, onSignOut, onClose }: Props) {
  const name = displayName(user)
  const initial = (name[0] || '?').toUpperCase()

  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [thisSessionId, setThisSessionId] = useState<string | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [getProBusy, setGetProBusy] = useState(false)
  const [getProError, setGetProError] = useState<string | null>(null)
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

  const handleGetPro = useCallback(async () => {
    setGetProBusy(true)
    setGetProError(null)
    const result = await openGetPro()
    if (result.status === 'error') setGetProError(result.message)
    setGetProBusy(false)
  }, [])

  const load = useCallback(async () => {
    setPhase('loading')
    const { data: sessionData } = await supabase.auth.getSession()
    setThisSessionId(currentSessionId(sessionData.session?.access_token))
    const { data, error } = await supabase.rpc('get_account_sessions')
    if (error) {
      setPhase('error')
      return
    }
    setSessions((data ?? []) as SessionRow[])
    setPhase('ready')
  }, [])

  useEffect(() => { load() }, [load])

  const handleRevoke = useCallback(async (id: string) => {
    setRevokingId(id)
    const { error } = await supabase.rpc('revoke_account_session', { p_session_id: id })
    setRevokingId(null)
    if (!error) {
      setSessions(prev => prev.filter(s => s.id !== id))
    }
  }, [])

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-[#1C1729] rounded-xl shadow-xl w-full max-w-sm max-h-[80vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-line">
          <span className="text-sm font-semibold text-text">Profile</span>
          <button
            onClick={onClose}
            title="Close"
            className="flex items-center justify-center p-1.5 text-muted hover:text-text hover:bg-panel rounded-md transition-colors"
          >
            <Icon name="close" size={14} />
          </button>
        </div>

        {/* Identity */}
        <div className="flex items-center gap-3 px-4 py-4">
          <div className="flex items-center justify-center w-12 h-12 rounded-full bg-accent-soft text-accent text-lg font-semibold shrink-0">
            {initial}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text truncate">{name}</p>
            {user.email && <p className="text-xs text-muted truncate">{user.email}</p>}
          </div>
        </div>

        {/* Active sessions */}
        <div className="px-4 pb-2">
          <p className="text-xs font-semibold text-faint uppercase tracking-wide mb-2">
            Active sessions
          </p>

          {phase === 'loading' && (
            <div className="flex flex-col gap-2">
              {[1, 2].map(i => (
                <div key={i} className="h-14 bg-panel rounded-md animate-pulse" />
              ))}
            </div>
          )}

          {phase === 'error' && (
            <p className="text-xs text-muted py-2">Couldn’t load sessions. Try again later.</p>
          )}

          {phase === 'ready' && sessions.length === 0 && (
            <p className="text-xs text-muted py-2">No active sessions found.</p>
          )}

          {phase === 'ready' && sessions.length > 0 && (
            <ul className="flex flex-col gap-2">
              {sessions.map(s => {
                const isCurrent = thisSessionId != null && s.id === thisSessionId
                return (
                  <li
                    key={s.id}
                    className="flex items-center gap-3 px-3 py-2 rounded-md border border-line bg-canvas"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-text truncate flex items-center gap-1.5">
                        {describeDevice(s.user_agent)}
                        {isCurrent && (
                          <span className="text-[10px] font-semibold text-accent bg-accent-soft px-1.5 py-0.5 rounded-full">
                            This device
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-faint truncate">
                        {s.ip ? `${s.ip} · ` : ''}active {relativeTime(s.updated_at) || relativeTime(s.created_at)}
                      </p>
                    </div>
                    {isCurrent ? (
                      <span className="text-[11px] text-faint shrink-0">current</span>
                    ) : (
                      <button
                        onClick={() => handleRevoke(s.id)}
                        disabled={revokingId === s.id}
                        title="Sign out this session"
                        className="text-[11px] font-medium text-danger hover:underline disabled:opacity-50 shrink-0"
                      >
                        {revokingId === s.id ? '…' : 'Sign out'}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* Billing */}
        <div className="px-4 pb-2">
          <p className="text-xs font-semibold text-faint uppercase tracking-wide mb-2">
            Billing
          </p>
          {isPro ? (
            <div className="w-full flex items-center gap-2 px-3 py-2 rounded-md border border-line text-sm font-medium text-text">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5" />
              </svg>
              LinkVerse Pro is active
            </div>
          ) : (
            <>
              <button
                onClick={handleGetPro}
                disabled={getProBusy}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-line text-sm font-medium text-text hover:bg-panel transition-colors disabled:opacity-50"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
                  <line x1="1" y1="10" x2="23" y2="10" />
                </svg>
                {getProBusy ? 'Opening…' : 'Get Pro'}
              </button>
              <p className="text-[11px] text-faint mt-1.5">
                Opens LinkVerse Pro checkout on the website, signed in as this account.
              </p>
              {getProError && <p className="text-[11px] text-danger mt-1.5">{getProError}</p>}
            </>
          )}
        </div>

        {/* Sign out (this device) */}
        <div className="px-4 py-4 border-t border-line">
          <button
            onClick={onSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-line text-sm font-medium text-danger hover:bg-panel transition-colors"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            Sign out this device
          </button>
        </div>
      </div>
    </div>
  )
}
