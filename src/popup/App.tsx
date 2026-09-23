import React from 'react'
import { useAuth } from './hooks/useAuth'
import { ToastProvider } from './components/ui/Toast'
import { AuthScreen } from './components/AuthScreen'
import { PopupApp } from './PopupApp'
import { LibraryApp } from './LibraryApp'

// index.html is the toolbar popup; full-page.html (the options page / "Open
// full library") marks <body data-surface="library">.
const isLibrary = document.body.dataset.surface === 'library'

export default function App() {
  const { session, loading } = useAuth()

  return (
    <ToastProvider>
      {loading ? (
        <div className="flex items-center justify-center h-screen w-full bg-bg" aria-busy="true">
          <div className="w-6 h-6 rounded-full border-2 border-line-strong border-t-accent animate-spin" />
        </div>
      ) : !session ? (
        <AuthScreen wide={isLibrary} />
      ) : isLibrary ? (
        // Keyed by user so switching accounts resets all per-user state.
        <LibraryApp key={session.user.id} session={session} authLoading={loading} />
      ) : (
        <PopupApp key={session.user.id} session={session} authLoading={loading} />
      )}
    </ToastProvider>
  )
}
