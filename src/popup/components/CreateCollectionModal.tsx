import React, { useState } from 'react'
import { Button } from './Button'
import { Icon } from './Icon'
import type { Collection } from '../../types/interfaces'
import type { SWMessage, SWResponse } from '../../shared/messages'

interface Props {
  onCreated: (collection: Collection) => void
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

export function CreateCollectionModal({ onCreated, onClose }: Props) {
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleCreate() {
    const trimmed = name.trim()
    if (!trimmed || creating) return
    setCreating(true)
    setError(null)
    try {
      const resp = await sendMessage({ type: 'CREATE_COLLECTION', name: trimmed })
      if (resp.type === 'COLLECTION_CREATED') {
        onCreated(resp.collection)
        onClose()
      } else if (resp.type === 'ERROR') {
        setError(resp.message || 'Failed to create collection')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create collection')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-[#1C1729] rounded-xl shadow-xl w-full max-w-sm">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-line">
          <span className="text-sm font-semibold text-text flex items-center gap-2">
            <Icon name="collection" size={14} className="text-accent" />
            New collection
          </span>
          <button
            onClick={onClose}
            title="Close"
            className="flex items-center justify-center p-1.5 text-muted hover:text-text hover:bg-panel rounded-md transition-colors"
          >
            <Icon name="close" size={14} />
          </button>
        </div>

        {/* Body */}
        <div className="px-4 py-4">
          <label className="block text-xs font-medium text-muted mb-1.5">Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => { setName(e.target.value); if (error) setError(null) }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate()
              if (e.key === 'Escape') onClose()
            }}
            placeholder="e.g. Reading list"
            maxLength={60}
            autoFocus
            className="w-full text-sm px-3 py-2 rounded-md border border-line bg-canvas text-text placeholder:text-faint focus:outline-none focus:border-accent"
          />
          {error && (
            <p className="mt-2 text-xs text-danger flex items-center gap-1.5">
              <Icon name="error" size={12} />
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-line">
          <button
            onClick={onClose}
            className="text-xs font-medium text-muted hover:text-text px-3 py-2 rounded-md hover:bg-panel transition-colors"
          >
            Cancel
          </button>
          <Button
            onClick={handleCreate}
            disabled={creating || !name.trim()}
            className="flex items-center gap-1.5 !px-3 !py-2 text-xs"
            style={{ background: 'linear-gradient(135deg, #7C3AED, #A855F7)', border: 'none' }}
          >
            <Icon name="check" size={12} />
            <span>{creating ? 'Creating…' : 'Create'}</span>
          </Button>
        </div>
      </div>
    </div>
  )
}
