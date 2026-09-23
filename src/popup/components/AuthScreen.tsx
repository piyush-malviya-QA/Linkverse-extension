import React, { useState } from 'react'
import { Check, Eye, EyeOff, Mail } from 'lucide-react'
import { supabase } from '../../shared/supabase'
import { WEBSITE_URL } from '../../shared/supabaseConfig'
import { validatePassword } from '../../utils/passwordStrength'
import { Brand } from './Brand'
import { Button } from './ui/Button'
import { Field, Input } from './ui/Input'
import { SegmentedControl } from './ui/SegmentedControl'
import { cx } from './ui/cx'

type Mode = 'signin' | 'signup'

// Where Supabase sends the email-confirmation link: the website's shared
// landing page, the same one the mobile app and website signups use.
const EMAIL_REDIRECT_TO = `${WEBSITE_URL}/linkverse/auth/confirmed`

type Notice = { tone: 'error' | 'success'; message: string } | null

export function AuthScreen({ wide = false }: { wide?: boolean }) {
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState<Notice>(null)

  const isSignUp = mode === 'signup'
  const pw = validatePassword(password)
  const rules = [
    { ok: pw.minLength, label: '12+ characters' },
    { ok: pw.hasUpper, label: 'Uppercase' },
    { ok: pw.hasLower, label: 'Lowercase' },
    { ok: pw.hasDigit, label: 'Number' },
  ]
  const strength = rules.filter(r => r.ok).length
  const submitDisabled = loading || !email.trim() || !password || (isSignUp && !pw.valid)

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault()
    const trimmed = email.trim()
    if (!trimmed || !password) {
      setNotice({ tone: 'error', message: 'Enter both an email and a password.' })
      return
    }
    setLoading(true)
    setNotice(null)
    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: trimmed,
          password,
          options: { emailRedirectTo: EMAIL_REDIRECT_TO },
        })
        if (error) throw error
        // Empty identities array => the email is already registered (anti-enumeration).
        if (data.user && (data.user.identities?.length ?? 0) === 0) {
          setNotice({ tone: 'error', message: 'That email is already registered. Try signing in.' })
          setMode('signin')
          setPassword('')
          return
        }
        // No session => email confirmation is required; the user is NOT signed in yet.
        if (!data.session) {
          setNotice({ tone: 'success', message: 'Check your inbox for a confirmation link, then sign in.' })
          setMode('signin')
          setPassword('')
          return
        }
        // A session was returned => signed in immediately; useAuth picks it up.
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: trimmed, password })
        if (error) throw error
      }
    } catch (err) {
      setNotice({ tone: 'error', message: err instanceof Error ? err.message : 'Please try again.' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={cx('relative flex flex-col w-full overflow-hidden bg-bg', wide ? 'min-h-screen items-center justify-center p-6' : 'h-screen')}>
      {/* Brand glow */}
      <div aria-hidden className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[320px] rounded-full bg-accent/25 blur-[90px]" />

      <div className={cx('relative flex-1 flex flex-col justify-center px-7 py-8 w-full', wide && 'max-w-[400px] flex-none rounded-xl border border-line bg-surface/80 shadow-3 bg-glass')}>
        <Brand size={36} className="mb-7" />

        <h1 className="font-display text-xl font-bold text-ink">
          {isSignUp ? 'Create your library' : 'Welcome back'}
        </h1>
        <p className="text-sm text-ink-2 mt-1 mb-5">
          {isSignUp ? 'Save anything, find it in seconds, on every device.' : 'Sign in to sync links across your devices.'}
        </p>

        <SegmentedControl<Mode>
          label="Sign in or sign up"
          fill
          value={mode}
          onChange={m => { setMode(m); setNotice(null) }}
          options={[{ value: 'signin', label: 'Sign in' }, { value: 'signup', label: 'Create account' }]}
          className="mb-5"
        />

        {notice && (
          <div
            role={notice.tone === 'error' ? 'alert' : 'status'}
            className={cx(
              'flex items-start gap-2 mb-4 px-3 py-2.5 rounded-sm text-xs animate-fade-in',
              notice.tone === 'error' ? 'bg-danger/10 text-danger' : 'bg-ok/10 text-ok',
            )}
          >
            {notice.tone === 'success' && <Mail size={14} className="shrink-0 mt-px" />}
            {notice.message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <Field label="Email" htmlFor="lv-email">
            <Input
              id="lv-email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="email"
              autoFocus
              className="!h-10"
            />
          </Field>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="lv-password" className="text-xs font-semibold text-ink-2">Password</label>
              {!isSignUp && (
                <button
                  type="button"
                  onClick={() => chrome.tabs.create({ url: `${WEBSITE_URL}/reset-password` })}
                  className="text-xs font-semibold text-accent-bright hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <Input
                id="lv-password"
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••••••"
                autoCapitalize="none"
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                className="!h-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPw(s => !s)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-[6px] text-ink-3 hover:text-ink hover:bg-surface-3"
              >
                {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {isSignUp && (
              <div className="mt-1 animate-fade-in">
                <div className="flex gap-1" aria-hidden>
                  {[0, 1, 2, 3].map(i => (
                    <span
                      key={i}
                      className={cx(
                        'h-1 flex-1 rounded-full transition-colors duration-base',
                        i < strength ? (strength === 4 ? 'bg-ok' : strength >= 2 ? 'bg-warn' : 'bg-danger') : 'bg-surface-3',
                      )}
                    />
                  ))}
                </div>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2">
                  {rules.map(r => (
                    <li key={r.label} className={cx('flex items-center gap-1.5 text-2xs transition-colors', r.ok ? 'text-ok' : 'text-ink-3')}>
                      <span className={cx('w-3.5 h-3.5 rounded-full flex items-center justify-center border', r.ok ? 'bg-ok border-ok text-on-accent' : 'border-line-strong')}>
                        {r.ok && <Check size={9} strokeWidth={3} />}
                      </span>
                      {r.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <Button type="submit" size="lg" block loading={loading} disabled={submitDisabled} className="mt-1 !h-11">
            {isSignUp ? 'Create account' : 'Sign in'}
          </Button>
        </form>

        <p className="text-2xs text-ink-3 text-center mt-6">
          Your links sync privately between this browser and the Linkverse app.
        </p>
      </div>
    </div>
  )
}
