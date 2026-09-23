import React from 'react'
import { Dialog } from './ui/Dialog'
import { Kbd } from './ui/Kbd'

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)
export const MOD = isMac ? '⌘' : 'Ctrl'

const GROUPS: [string, [string[], string][]][] = [
  ['Anywhere', [
    [[MOD, 'K'], 'Command palette'],
    [['/'], 'Search'],
    [['?'], 'Show shortcuts'],
    [[','], 'Settings'],
  ]],
  ['Saving', [
    [['↵'], 'Save current page'],
    [[MOD, '↵'], 'Save from tag field'],
    [[isMac ? '⌘' : 'Ctrl', '⇧', 'S'], 'Open Linkverse (browser)'],
    [['Alt', '⇧', 'S'], 'Quick-save without popup'],
  ]],
  ['Library', [
    [['J'], 'Next link'],
    [['K'], 'Previous link'],
    [['↵'], 'Open link'],
    [['E'], 'Edit'],
    [['P'], 'Pin / unpin'],
    [['R'], 'Mark read / unread'],
    [['A'], 'Archive'],
    [['C'], 'Copy URL'],
    [['⌫'], 'Delete (undoable)'],
    [['X'], 'Select (library page)'],
  ]],
]

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" size="md">
      <div className="grid gap-4 sm:grid-cols-2">
        {GROUPS.map(([title, rows]) => (
          <section key={title} className={title === 'Library' ? 'sm:row-span-2' : ''}>
            <h3 className="text-2xs font-semibold uppercase tracking-wider text-ink-3 mb-1.5">{title}</h3>
            <ul className="flex flex-col">
              {rows.map(([keys, label]) => (
                <li key={label} className="flex items-center justify-between gap-3 py-1.5 border-b border-line last:border-0">
                  <span className="text-sm text-ink-2">{label}</span>
                  <span className="flex items-center gap-1">{keys.map(k => <Kbd key={k}>{k}</Kbd>)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
