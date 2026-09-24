import React from 'react'
import { HardDrive, Keyboard, Laptop, LibraryBig, LogIn, LogOut, Moon, Settings, Sun } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { Popover, MenuItem, MenuLabel, MenuSeparator } from './ui/Popover'
import { Avatar } from './ui/Avatar'
import type { ThemePref } from '../../shared/theme'

interface Props {
  /** Null when signed out: links are kept in this browser only. */
  user: User | null
  theme: ThemePref
  onTheme: (t: ThemePref) => void
  onSettings: () => void
  onShortcuts: () => void
  onOpenLibrary?: () => void
  onSignOut: () => void
  /** Signed out: open Account settings to sign in. */
  onSignIn: () => void
  align?: 'start' | 'end'
  side?: 'top' | 'bottom'
  trigger?: 'avatar' | 'row'
}

export function displayName(user: User): string {
  const meta = user.user_metadata as { full_name?: string; name?: string } | undefined
  return meta?.full_name || meta?.name || (user.email ? user.email.split('@')[0] : 'Account')
}

const LOCAL_NAME = 'This browser'
const LOCAL_DETAIL = 'Not signed in · links stay here'

function LocalBadge({ size }: { size: number }) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-full bg-surface-3 text-ink-2 border border-line shrink-0"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <HardDrive size={Math.round(size * 0.5)} />
    </span>
  )
}

export function AccountMenu({ user, theme, onTheme, onSettings, onShortcuts, onOpenLibrary, onSignOut, onSignIn, align = 'end', side = 'bottom', trigger = 'avatar' }: Props) {
  const name = user ? displayName(user) : LOCAL_NAME
  const detail = user ? user.email : LOCAL_DETAIL
  const badge = (size: number) => (user ? <Avatar name={name} size={size} /> : <LocalBadge size={size} />)
  return (
    <Popover
      align={align}
      side={side}
      width={240}
      trigger={p => trigger === 'avatar' ? (
        <button {...p} type="button" aria-label="Account menu" className="rounded-full ml-0.5 ring-offset-2 ring-offset-bg hover:ring-2 hover:ring-accent/40 transition">
          {badge(28)}
        </button>
      ) : (
        <button {...p} type="button" className="w-full flex items-center gap-2.5 p-2 rounded-md hover:bg-surface-3 transition-colors text-left">
          {badge(30)}
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-medium text-ink truncate">{name}</span>
            <span className="block text-2xs text-ink-3 truncate">{detail}</span>
          </span>
        </button>
      )}
    >
      {close => (
        <>
          {trigger === 'avatar' && (
            <>
              <div className="flex items-center gap-2.5 px-2 py-2">
                {badge(32)}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink truncate">{name}</p>
                  <p className="text-2xs text-ink-3 truncate">{detail}</p>
                </div>
              </div>
              <MenuSeparator />
            </>
          )}
          {onOpenLibrary && (
            <MenuItem icon={<LibraryBig size={14} />} onSelect={() => { close(); onOpenLibrary() }}>Open full library</MenuItem>
          )}
          <MenuItem icon={<Settings size={14} />} shortcut="," onSelect={() => { close(); onSettings() }}>Settings</MenuItem>
          <MenuItem icon={<Keyboard size={14} />} shortcut="?" onSelect={() => { close(); onShortcuts() }}>Keyboard shortcuts</MenuItem>
          <MenuSeparator />
          <MenuLabel>Appearance</MenuLabel>
          <div className="grid grid-cols-3 gap-1 px-1 pb-1" role="radiogroup" aria-label="Theme">
            {([
              ['system', 'Auto', <Laptop key="s" size={14} />],
              ['light', 'Light', <Sun key="l" size={14} />],
              ['dark', 'Dark', <Moon key="d" size={14} />],
            ] as const).map(([value, label, icon]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                onClick={() => onTheme(value)}
                className={
                  'flex flex-col items-center gap-1 py-2 rounded-[6px] text-2xs font-medium border transition-colors ' +
                  (theme === value
                    ? 'bg-accent/15 border-accent/40 text-accent-bright'
                    : 'border-line text-ink-2 hover:bg-surface-3 hover:text-ink')
                }
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
          <MenuSeparator />
          {user ? (
            <MenuItem icon={<LogOut size={14} />} tone="danger" onSelect={() => { close(); onSignOut() }}>Sign out</MenuItem>
          ) : (
            <MenuItem icon={<LogIn size={14} />} onSelect={() => { close(); onSignIn() }}>Sign in to get Pro</MenuItem>
          )}
        </>
      )}
    </Popover>
  )
}
