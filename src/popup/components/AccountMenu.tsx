import React from 'react'
import { Keyboard, Laptop, LibraryBig, LogOut, Moon, Settings, Sun } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { Popover, MenuItem, MenuLabel, MenuSeparator } from './ui/Popover'
import { Avatar } from './ui/Avatar'
import type { ThemePref } from '../../shared/theme'

interface Props {
  user: User
  theme: ThemePref
  onTheme: (t: ThemePref) => void
  onSettings: () => void
  onShortcuts: () => void
  onOpenLibrary?: () => void
  onSignOut: () => void
  align?: 'start' | 'end'
  side?: 'top' | 'bottom'
  trigger?: 'avatar' | 'row'
}

export function displayName(user: User): string {
  const meta = user.user_metadata as { full_name?: string; name?: string } | undefined
  return meta?.full_name || meta?.name || (user.email ? user.email.split('@')[0] : 'Account')
}

export function AccountMenu({ user, theme, onTheme, onSettings, onShortcuts, onOpenLibrary, onSignOut, align = 'end', side = 'bottom', trigger = 'avatar' }: Props) {
  const name = displayName(user)
  return (
    <Popover
      align={align}
      side={side}
      width={240}
      trigger={p => trigger === 'avatar' ? (
        <button {...p} type="button" aria-label="Account menu" className="rounded-full ml-0.5 ring-offset-2 ring-offset-bg hover:ring-2 hover:ring-accent/40 transition">
          <Avatar name={name} size={28} />
        </button>
      ) : (
        <button {...p} type="button" className="w-full flex items-center gap-2.5 p-2 rounded-md hover:bg-surface-3 transition-colors text-left">
          <Avatar name={name} size={30} />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-medium text-ink truncate">{name}</span>
            <span className="block text-2xs text-ink-3 truncate">{user.email}</span>
          </span>
        </button>
      )}
    >
      {close => (
        <>
          {trigger === 'avatar' && (
            <>
              <div className="flex items-center gap-2.5 px-2 py-2">
                <Avatar name={name} size={32} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink truncate">{name}</p>
                  <p className="text-2xs text-ink-3 truncate">{user.email}</p>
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
          <MenuItem icon={<LogOut size={14} />} tone="danger" onSelect={() => { close(); onSignOut() }}>Sign out</MenuItem>
        </>
      )}
    </Popover>
  )
}
