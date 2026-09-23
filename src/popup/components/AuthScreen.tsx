import React, { useState } from 'react'
import { Button } from './Button'
import { Toast } from './Toast'
import logo from '../assets/logo.png'
import { supabase } from '../../shared/supabase'
import { WEBSITE_URL } from '../../shared/supabaseConfig'
import { validatePassword } from '../../utils/passwordStrength'

type Mode = 'signin' | 'signup'

// Where Supabase sends the email-confirmation link: the website's shared
// landing page, the same one the mobile app and website signups use.
const EMAIL_REDIRECT_TO = `${WEBSITE_URL}/linkverse/auth/confirmed`

function PwRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className={`flex items-center gap-1.5 text-xs ${ok ? 'text-text2' : 'text-faint'}`}>
      <span aria-hidden>{ok ? '✓' : '○'}</span>
      <span>{label}</span>
    </div>
  )
}

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  const isSignUp = mode === 'signup'
  const pwCheck = validatePassword(password)
  const submitDisabled = loading || !email.trim() || !password || (isSignUp && !pwCheck.valid)

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault()
    const trimmed = email.trim()
    if (!trimmed || !password) {
      setToast({ message: 'Enter both an email and a password.', type: 'error' })
      return
    }
    setLoading(true)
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
          setToast({ message: 'That email is already registered. Try signing in.', type: 'error' })
          setMode('signin')
          setPassword('')
          return
        }
        // No session => email confirmation is required; the user is NOT signed in yet.
        if (!data.session) {
          setToast({ message: 'Check your email for a confirmation link, then sign in.', type: 'success' })
          setMode('signin')
          setPassword('')
          return
        }
        // A session was returned => confirmation is disabled; signed in immediately.
        // onAuthStateChange in App.tsx will pick up the new session.
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: trimmed, password })
        if (error) throw error
        // onAuthStateChange in App.tsx will pick up the new session.
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Please try again.'
      setToast({ message, type: 'error' })
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full text-sm px-3 py-2.5 rounded-md border border-line bg-canvas text-text placeholder:text-faint focus:outline-none focus:border-accent transition-colors'

  return (
    <div className="flex flex-col h-screen w-full max-w-2xl mx-auto bg-[var(--color-bg)]">
      <div className="flex-1 overflow-y-auto flex flex-col justify-center px-6 py-8">
        <div className="flex items-center gap-2.5 mb-6">
          <img src={logo} alt="Linkverse" className="w-9 h-9 rounded-md shrink-0" />
          <span className="text-base font-semibold text-text">Linkverse</span>
        </div>

        <h1 className="text-xl font-bold text-text tracking-tight">
          {isSignUp ? 'Create account' : 'Welcome back'}
        </h1>
        <p className="text-sm text-muted mt-1 mb-6">
          {isSignUp ? 'Sign up to use Linkverse.' : 'Sign in to your Linkverse account.'}
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div>
            <label className="block text-xs font-semibold text-text2 mb-1.5">Email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="email"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-text2 mb-1.5">Password</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              autoCapitalize="none"
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              className={inputClass}
            />
            {!isSignUp && (
              <button
                type="button"
                onClick={() => chrome.tabs.create({ url: `${WEBSITE_URL}/linkverse/reset-password` })}
                className="block ml-auto mt-1.5 text-xs font-semibold text-accent hover:underline"
              >
                Forgot password?
              </button>
            )}
          </div>

          {isSignUp && (
            <div className="flex flex-col gap-1 mt-0.5">
              <PwRule ok={pwCheck.minLength} label="At least 12 characters" />
              <PwRule ok={pwCheck.hasUpper} label="At least one uppercase letter" />
              <PwRule ok={pwCheck.hasLower} label="At least one lowercase letter" />
              <PwRule ok={pwCheck.hasDigit} label="At least one digit" />
            </div>
          )}

          <Button
            type="submit"
            disabled={submitDisabled}
            className="w-full !py-2.5 mt-1"
            style={{ background: 'linear-gradient(135deg, #7C3AED, #A855F7)', border: 'none' }}
          >
            {loading ? 'Please wait…' : isSignUp ? 'Sign Up' : 'Sign In'}
          </Button>
        </form>

        <button
          type="button"
          onClick={() => { setMode(isSignUp ? 'signin' : 'signup'); setToast(null) }}
          disabled={loading}
          className="text-sm text-muted mt-5 text-center hover:text-text transition-colors disabled:opacity-50"
        >
          {isSignUp ? 'Already have an account? ' : "Don't have an account? "}
          <span className="text-accent font-semibold">{isSignUp ? 'Sign In' : 'Sign Up'}</span>
        </button>
      </div>

      {toast && (
        <Toast message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />
      )}
    </div>
  )
}
