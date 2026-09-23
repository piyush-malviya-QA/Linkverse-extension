import React, { useState } from 'react'
import { ArrowDown, ArrowUp, Check, GripVertical, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { Collection } from '../../../types/interfaces'
import type { Library } from '../../state/useLibrary'
import { COLLECTION_SWATCHES } from '../../../styles/tokens'
import { IconButton, Button } from '../ui/Button'
import { Popover } from '../ui/Popover'
import { Input } from '../ui/Input'
import { CollectionDot } from '../CollectionSelect'
import { useToast } from '../ui/Toast'
import { plural } from '../../lib/format'
import { toErrorMessage } from '../../lib/api'
import { cx } from '../ui/cx'

export function CollectionsSettings({ library, counts, onNew }: { library: Library; counts: Map<string, number>; onNew: () => void }) {
  const { collections } = library
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const toast = useToast()

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast({ message: ok }) }
    catch (err) { toast({ message: toErrorMessage(err), tone: 'error' }) }
  }

  const move = (id: string, delta: number) => {
    const ids = collections.map(c => c.id)
    const i = ids.indexOf(id)
    const j = i + delta
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    library.reorderCollections(ids)
  }

  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return
    const ids = collections.map(c => c.id).filter(id => id !== dragId)
    ids.splice(ids.indexOf(targetId), 0, dragId)
    library.reorderCollections(ids)
    setDragId(null)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-ink-2">{plural(collections.length, 'collection')} · drag to reorder</p>
        <Button size="sm" variant="secondary" icon={<Plus size={13} />} onClick={onNew}>New</Button>
      </div>
      <ul className="flex flex-col rounded-md border border-line bg-surface overflow-hidden">
        {collections.length === 0 && <li className="px-3 py-4 text-xs text-ink-3 text-center">No collections yet.</li>}
        {collections.map((c, i) => (
          <li
            key={c.id}
            draggable={editing !== c.id}
            onDragStart={() => setDragId(c.id)}
            onDragOver={e => e.preventDefault()}
            onDrop={() => dropOn(c.id)}
            onDragEnd={() => setDragId(null)}
            className={cx('group flex items-center gap-2 pl-1.5 pr-1.5 h-11 border-b border-line last:border-0 transition-colors', dragId === c.id && 'opacity-40', 'hover:bg-surface-3/60')}
          >
            <GripVertical size={14} className="text-ink-3 cursor-grab shrink-0" aria-hidden />
            <ColorPicker collection={c} onPick={color => library.recolorCollection(c.id, color)} />
            {editing === c.id ? (
              <form
                className="flex-1 flex items-center gap-1"
                onSubmit={e => { e.preventDefault(); const n = draft.trim(); if (n) run(() => library.renameCollection(c.id, n)); setEditing(null) }}
              >
                <Input autoFocus value={draft} onChange={e => setDraft(e.target.value)} maxLength={60} className="!h-8" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(null) } }} />
                <IconButton type="submit" label="Save" size="sm" tone="accent"><Check size={14} /></IconButton>
                <IconButton label="Cancel" size="sm" onClick={() => setEditing(null)}><X size={14} /></IconButton>
              </form>
            ) : confirm === c.id ? (
              <div className="flex-1 flex items-center gap-2 min-w-0">
                <span className="flex-1 text-xs text-ink-2 truncate">
                  Delete “{c.name}”? {counts.get(c.id) ? `${plural(counts.get(c.id)!, 'link')} will become unsorted.` : ''}
                </span>
                <Button size="sm" variant="danger" onClick={() => { setConfirm(null); run(() => library.deleteCollection(c.id), 'Collection deleted') }}>Delete</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
              </div>
            ) : (
              <>
                <span className="flex-1 min-w-0 text-sm text-ink truncate">{c.name}</span>
                <span className="text-2xs text-ink-3 tabular-nums mr-1">{counts.get(c.id) ?? 0}</span>
                <div className="flex items-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                  <IconButton label="Move up" size="sm" disabled={i === 0} onClick={() => move(c.id, -1)}><ArrowUp size={13} /></IconButton>
                  <IconButton label="Move down" size="sm" disabled={i === collections.length - 1} onClick={() => move(c.id, 1)}><ArrowDown size={13} /></IconButton>
                  <IconButton label="Rename" size="sm" onClick={() => { setEditing(c.id); setDraft(c.name); setConfirm(null) }}><Pencil size={13} /></IconButton>
                  <IconButton label="Delete" size="sm" tone="danger" tooltipAlign="end" onClick={() => { setConfirm(c.id); setEditing(null) }}><Trash2 size={13} /></IconButton>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function ColorPicker({ collection, onPick }: { collection: Collection; onPick: (c: string) => void }) {
  return (
    <Popover
      width={172}
      role="dialog"
      trigger={p => (
        <button {...p} type="button" aria-label="Change colour" className="w-6 h-6 rounded-[6px] flex items-center justify-center hover:bg-surface-3 shrink-0">
          <CollectionDot color={collection.color} className="!w-3 !h-3" />
        </button>
      )}
    >
      {close => (
        <div className="grid grid-cols-4 gap-2 p-2">
          {COLLECTION_SWATCHES.map(c => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => { onPick(c); close() }}
              className={cx('w-7 h-7 rounded-full hover:scale-110 transition-transform', collection.color?.toLowerCase() === c.toLowerCase() && 'ring-2 ring-offset-2 ring-offset-surface-2 ring-ink/60')}
              style={{ background: c }}
            />
          ))}
        </div>
      )}
    </Popover>
  )
}
