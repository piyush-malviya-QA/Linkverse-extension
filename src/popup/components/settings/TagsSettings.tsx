import React, { useMemo, useState } from 'react'
import { Check, Hash, Pencil, Trash2, X } from 'lucide-react'
import type { Library } from '../../state/useLibrary'
import { IconButton, Button } from '../ui/Button'
import { Input, SearchField } from '../ui/Input'
import { useToast } from '../ui/Toast'
import { plural, toTag } from '../../lib/format'
import { toErrorMessage } from '../../lib/api'

export function TagsSettings({ library, tags }: { library: Library; tags: [string, number][] }) {
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)
  const toast = useToast()
  const known = useMemo(() => new Set(tags.map(([t]) => t)), [tags])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? tags.filter(([t]) => t.includes(s)) : tags
  }, [q, tags])

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast({ message: ok }) }
    catch (err) { toast({ message: toErrorMessage(err), tone: 'error' }) }
  }

  const rename = (from: string) => {
    const to = toTag(draft)
    setEditing(null)
    if (!to || to === from) return
    run(() => library.renameTag(from, to), known.has(to) ? `Merged into #${to}` : `Renamed to #${to}`)
  }

  return (
    <div className="flex flex-col gap-3">
      <SearchField value={q} onChange={setQ} placeholder={`Search ${plural(tags.length, 'tag')}…`} shortcut="" />
      <ul className="flex flex-col rounded-md border border-line bg-surface overflow-hidden max-h-[340px] overflow-y-auto">
        {shown.length === 0 && <li className="px-3 py-4 text-xs text-ink-3 text-center">{tags.length ? 'No matching tags.' : 'No tags yet — add some when saving.'}</li>}
        {shown.map(([t, n]) => (
          <li key={t} className="group flex items-center gap-2 px-2.5 h-10 border-b border-line last:border-0 hover:bg-surface-3/60">
            <Hash size={13} className="text-ink-3 shrink-0" />
            {editing === t ? (
              <form className="flex-1 flex items-center gap-1" onSubmit={e => { e.preventDefault(); rename(t) }}>
                <Input autoFocus value={draft} onChange={e => setDraft(e.target.value)} className="!h-8" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(null) } }} />
                <IconButton type="submit" label={known.has(toTag(draft)) && toTag(draft) !== t ? 'Merge' : 'Save'} size="sm" tone="accent"><Check size={14} /></IconButton>
                <IconButton label="Cancel" size="sm" onClick={() => setEditing(null)}><X size={14} /></IconButton>
              </form>
            ) : confirm === t ? (
              <div className="flex-1 flex items-center gap-2 min-w-0">
                <span className="flex-1 text-xs text-ink-2 truncate">Remove #{t} from {plural(n, 'link')}?</span>
                <Button size="sm" variant="danger" onClick={() => { setConfirm(null); run(() => library.deleteTag(t), `Removed #${t}`) }}>Remove</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
              </div>
            ) : (
              <>
                <span className="flex-1 min-w-0 text-sm text-ink truncate">{t}</span>
                <span className="text-2xs text-ink-3 tabular-nums">{n}</span>
                <div className="flex items-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                  <IconButton label="Rename or merge" size="sm" onClick={() => { setEditing(t); setDraft(t); setConfirm(null) }}><Pencil size={13} /></IconButton>
                  <IconButton label="Delete" size="sm" tone="danger" tooltipAlign="end" onClick={() => { setConfirm(t); setEditing(null) }}><Trash2 size={13} /></IconButton>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="text-2xs text-ink-3">Renaming a tag to one that already exists merges them.</p>
    </div>
  )
}
