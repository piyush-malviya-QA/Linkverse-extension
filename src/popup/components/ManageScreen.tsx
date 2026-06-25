import React, { useMemo, useState } from 'react'
import type { Link, Collection } from '../../types/interfaces'
import type { SWMessage, SWResponse } from '../../shared/messages'
import { Icon } from './Icon'

interface Props {
  collections: Collection[]
  links: Link[]
  onChanged: () => void
  onClose: () => void
}

function sendMessage(msg: SWMessage): Promise<SWResponse> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response: SWResponse) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError)
      resolve(response)
    })
  })
}

export function ManageScreen({ collections, links, onChanged, onClose }: Props) {
  // Which row is being renamed / confirmed for deletion, keyed by a stable id.
  const [editKey, setEditKey] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [confirmKey, setConfirmKey] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Inline "create collection" affordance.
  const [adding, setAdding] = useState(false)
  const [addValue, setAddValue] = useState('')

  // Link counts per collection, and the derived tag list with usage counts.
  const collectionCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of links) if (l.collectionId) m.set(l.collectionId, (m.get(l.collectionId) ?? 0) + 1)
    return m
  }, [links])

  const tags = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of links) for (const t of l.tags ?? []) m.set(t, (m.get(t) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [links])

  function startEdit(key: string, current: string) {
    setError(null)
    setConfirmKey(null)
    setEditKey(key)
    setEditValue(current)
  }

  function cancelEdit() {
    setEditKey(null)
    setEditValue('')
  }

  async function run(key: string, msg: SWMessage, ok: (r: SWResponse) => boolean) {
    setBusyKey(key)
    setError(null)
    try {
      const resp = await sendMessage(msg)
      if (resp.type === 'ERROR' || !ok(resp)) {
        setError(resp.type === 'ERROR' ? resp.message : 'Action failed')
        return
      }
      cancelEdit()
      setConfirmKey(null)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setBusyKey(null)
    }
  }

  async function createCollection() {
    const name = addValue.trim()
    if (!name) return
    await run('add', { type: 'CREATE_COLLECTION', name }, r => r.type === 'COLLECTION_CREATED')
    setAdding(false)
    setAddValue('')
  }

  const renameCollection = (id: string) => {
    const name = editValue.trim()
    if (!name) return
    return run(`col:${id}`, { type: 'RENAME_COLLECTION', id, name }, r => r.type === 'COLLECTION_UPDATED')
  }
  const deleteCollection = (id: string) =>
    run(`col:${id}`, { type: 'DELETE_COLLECTION', id }, r => r.type === 'COLLECTION_DELETED' && r.success)

  const renameTag = (oldName: string) => {
    const newName = editValue.trim()
    if (!newName || newName === oldName) { cancelEdit(); return }
    return run(`tag:${oldName}`, { type: 'RENAME_TAG', oldName, newName }, r => r.type === 'TAG_UPDATED')
  }
  const deleteTag = (name: string) =>
    run(`tag:${name}`, { type: 'DELETE_TAG', name }, r => r.type === 'TAG_UPDATED')

  // A single editable/deletable row, used for both collections and tags.
  function Row({
    rowKey, label, count, onRename, onDelete,
  }: {
    rowKey: string
    label: string
    count: number
    onRename: () => void
    onDelete: () => void
  }) {
    const isEditing = editKey === rowKey
    const isConfirming = confirmKey === rowKey
    const isBusy = busyKey === rowKey

    if (isEditing) {
      return (
        <div className="flex items-center gap-1.5 px-3 py-2 border-b border-line last:border-b-0">
          <input
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') onRename(); if (e.key === 'Escape') cancelEdit() }}
            maxLength={60}
            autoFocus
            className="flex-1 text-xs px-2 py-1 rounded-md border border-line bg-canvas text-text focus:outline-none focus:border-accent"
          />
          <button onClick={onRename} disabled={isBusy} title="Save"
            className="flex items-center justify-center p-1.5 text-accent hover:bg-accent-soft rounded-md disabled:opacity-50">
            <Icon name="check" size={14} />
          </button>
          <button onClick={cancelEdit} disabled={isBusy} title="Cancel"
            className="flex items-center justify-center p-1.5 text-muted hover:text-text hover:bg-panel rounded-md">
            <Icon name="close" size={14} />
          </button>
        </div>
      )
    }

    return (
      <div className="flex items-center gap-2 px-3 py-2 border-b border-line last:border-b-0">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-text truncate">{label}</p>
          <p className="text-[11px] text-faint">{count} {count === 1 ? 'link' : 'links'}</p>
        </div>
        {isConfirming ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] text-muted">Delete?</span>
            <button onClick={onDelete} disabled={isBusy}
              className="text-[11px] font-semibold text-danger hover:underline disabled:opacity-50">
              {isBusy ? '…' : 'Yes'}
            </button>
            <button onClick={() => setConfirmKey(null)} disabled={isBusy}
              className="text-[11px] text-muted hover:text-text">No</button>
          </div>
        ) : (
          <div className="flex items-center gap-0.5 shrink-0">
            <button onClick={() => startEdit(rowKey, label)} title="Rename"
              className="flex items-center justify-center p-1.5 text-muted hover:text-text hover:bg-panel rounded-md transition-colors">
              <Icon name="edit" size={13} />
            </button>
            <button onClick={() => { setError(null); setEditKey(null); setConfirmKey(rowKey) }} title="Delete"
              className="flex items-center justify-center p-1.5 text-muted hover:text-danger hover:bg-panel rounded-md transition-colors">
              <Icon name="delete" size={13} />
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-[#1C1729] rounded-xl shadow-xl w-full max-w-sm max-h-[80vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-line shrink-0">
          <span className="text-sm font-semibold text-text">Manage collections & tags</span>
          <button onClick={onClose} title="Close"
            className="flex items-center justify-center p-1.5 text-muted hover:text-text hover:bg-panel rounded-md transition-colors">
            <Icon name="close" size={14} />
          </button>
        </div>

        {error && (
          <div className="mx-4 mt-3 px-3 py-2 text-xs rounded-md bg-[rgba(248,113,122,0.12)] text-danger flex items-center gap-1.5">
            <Icon name="error" size={12} />
            {error}
          </div>
        )}

        <div className="overflow-y-auto px-4 py-4 flex flex-col gap-5">
          {/* Collections */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-faint uppercase tracking-wide">
                Collections ({collections.length})
              </p>
              {!adding && (
                <button
                  onClick={() => { setError(null); setEditKey(null); setConfirmKey(null); setAdding(true) }}
                  className="flex items-center gap-1 text-xs text-accent hover:text-accent2 transition-colors px-1.5 py-1 rounded-md hover:bg-accent-soft"
                >
                  <Icon name="plus" size={12} />
                  New collection
                </button>
              )}
            </div>

            {adding && (
              <div className="flex items-center gap-1.5 mb-2">
                <input
                  value={addValue}
                  onChange={e => setAddValue(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') createCollection(); if (e.key === 'Escape') { setAdding(false); setAddValue('') } }}
                  placeholder="Collection name"
                  maxLength={60}
                  autoFocus
                  className="flex-1 text-xs px-2 py-1.5 rounded-md border border-line bg-canvas text-text placeholder:text-faint focus:outline-none focus:border-accent"
                />
                <button onClick={createCollection} disabled={busyKey === 'add' || !addValue.trim()} title="Create"
                  className="flex items-center justify-center p-1.5 text-accent hover:bg-accent-soft rounded-md disabled:opacity-50">
                  <Icon name="check" size={14} />
                </button>
                <button onClick={() => { setAdding(false); setAddValue('') }} disabled={busyKey === 'add'} title="Cancel"
                  className="flex items-center justify-center p-1.5 text-muted hover:text-text hover:bg-panel rounded-md">
                  <Icon name="close" size={14} />
                </button>
              </div>
            )}

            {collections.length === 0 ? (
              !adding && <p className="text-xs text-muted py-1">No collections yet.</p>
            ) : (
              <div className="rounded-lg border border-line overflow-hidden">
                {collections.map(col => (
                  <Row
                    key={col.id}
                    rowKey={`col:${col.id}`}
                    label={col.name}
                    count={collectionCounts.get(col.id) ?? 0}
                    onRename={() => renameCollection(col.id)}
                    onDelete={() => deleteCollection(col.id)}
                  />
                ))}
              </div>
            )}
            <p className="text-[11px] text-faint mt-1.5">
              Deleting a collection keeps its links — they just become uncategorized.
            </p>
          </section>

          {/* Tags */}
          <section>
            <p className="text-xs font-semibold text-faint uppercase tracking-wide mb-2">
              Tags ({tags.length})
            </p>
            {tags.length === 0 ? (
              <p className="text-xs text-muted py-1">No tags yet.</p>
            ) : (
              <div className="rounded-lg border border-line overflow-hidden">
                {tags.map(([tag, count]) => (
                  <Row
                    key={tag}
                    rowKey={`tag:${tag}`}
                    label={tag}
                    count={count}
                    onRename={() => renameTag(tag)}
                    onDelete={() => deleteTag(tag)}
                  />
                ))}
              </div>
            )}
            <p className="text-[11px] text-faint mt-1.5">
              Renaming or deleting a tag updates every link that uses it.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
