import React from 'react'
import { Button } from './Button'
import { Icon } from './Icon'
import logo from '../assets/logo.png'
import type { Collection } from '../../types/interfaces'

interface Props {
  onSave: () => void
  saving: boolean
  collections: Collection[]
  theme: 'dark' | 'light'
  onThemeToggle: () => void
  userEmail: string | null
  onOpenProfile: () => void
  onOpenManage: () => void
}

export function Header({ onSave, saving, theme, onThemeToggle, userEmail, onOpenProfile, onOpenManage }: Props) {
  function openFullPage() {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/popup/full-page.html') })
  }

  return (
    <div className="flex items-center justify-between px-4 py-3 border-b border-line shrink-0 gap-2 min-w-0">
      {/* Logo + title */}
      <div className="flex items-center gap-2.5 shrink-0">
        <img src={logo} alt="Linkverse" className="w-7 h-7 rounded-md shrink-0" />
        <span className="text-sm font-semibold text-text truncate">Linkverse</span>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onOpenManage}
          title="Manage collections & tags"
          className="flex items-center justify-center p-1.5 text-muted hover:text-text transition-colors rounded-md hover:bg-panel shrink-0"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3"/>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
          </svg>
        </button>
        <button
          onClick={openFullPage}
          title="Open full page library"
          className="flex items-center justify-center p-1.5 text-muted hover:text-text transition-colors rounded-md hover:bg-panel shrink-0"
        >
          <Icon name="external" size={14} />
        </button>
        <button
          onClick={onThemeToggle}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex items-center justify-center p-1.5 text-faint hover:text-text transition-colors rounded-md hover:bg-panel shrink-0"
        >
          {theme === 'dark' ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
            </svg>
          )}
        </button>
        <button
          onClick={onOpenProfile}
          title={userEmail ? `Profile (${userEmail})` : 'Profile'}
          className="flex items-center justify-center p-1.5 text-faint hover:text-text transition-colors rounded-md hover:bg-panel shrink-0"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
            <circle cx="12" cy="7" r="4"/>
          </svg>
        </button>
        <Button
          onClick={onSave}
          disabled={saving}
          className="flex items-center gap-1 !px-2.5 !py-1.5 text-xs shrink-0"
          style={{ background: 'linear-gradient(135deg, #7C3AED, #A855F7)', border: 'none' }}
        >
          <Icon name="plus" size={12} />
          <span>Save</span>
        </Button>
      </div>
    </div>
  )
}
