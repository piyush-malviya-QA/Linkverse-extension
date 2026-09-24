import React from 'react'
import { useAuth } from './hooks/useAuth'
import { ToastProvider } from './components/ui/Toast'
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
      ) : isLibrary ? (
        // Keyed by user so signing in, out, or switching accounts resets all
        // per-library state. No account is needed: signed out, links are
        // kept in this browser only.
        <LibraryApp key={session?.user.id ?? 'local'} session={session} authLoading={loading} />
      ) : (
        <PopupApp key={session?.user.id ?? 'local'} session={session} authLoading={loading} />
      )}
    </ToastProvider>
  )
}
