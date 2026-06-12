import React, { useState } from 'react'
import { Button } from './Button'
import { Icon } from './Icon'
import logo from '../assets/logo.png'
import type { Collection } from '../../types/interfaces'
import type { SWMessage, SWResponse } from '../../shared/messages'

interface Props {
  onSave: () => void
  saving: boolean
  collections: Collection[]
  onCreateCollection: (collection: Collection) => void
}

function sendMessage(msg: SWMessage): Promise<SWResponse> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response: SWResponse) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError)
      resolve(response)
    })
  })
}

export function Header({ onSave, saving, onCreateCollection }: Props) {
  const [showCreateCollection, setShowCreateCollection] = useState(false)
  const [newCollectionName, setNewCollectionName] = useState('')
  const [creatingCollection, setCreatingCollection] = useState(false)

  function openFullPage() {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/popup/full-page.html') })
  }

  async function handleCreateCollection() {
    if (!newCollectionName.trim()) return
    setCreatingCollection(true)
    try {
      const resp = await sendMessage({ type: 'CREATE_COLLECTION', name: newCollectionName.trim() })
      if (resp.type === 'COLLECTION_CREATED') {
        onCreateCollection(resp.collection)
        setShowCreateCollection(false)
        setNewCollectionName('')
      }
    } catch (err) {
      console.error('Failed to create collection:', err)
    } finally {
      setCreatingCollection(false)
    }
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
        {showCreateCollection ? (
          <div className="flex items-center gap-1 shrink-0">
            <input
              type="text"
              value={newCollectionName}
              onChange={e => setNewCollectionName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleCreateCollection() }}
              placeholder="Name"
              className="w-20 min-w-[120px] text-xs px-2 py-1 rounded-md border border-line bg-canvas text-text placeholder:text-faint focus:outline-none focus:border-accent"
              autoFocus
            />
            <button
              onClick={handleCreateCollection}
              disabled={creatingCollection || !newCollectionName.trim()}
              className="flex items-center justify-center p-1.5 text-accent hover:text-accent2 hover:bg-accent-soft rounded-md transition-colors disabled:opacity-50"
              title="Add"
            >
              <Icon name="check" size={14} />
            </button>
            <button
              onClick={() => { setShowCreateCollection(false); setNewCollectionName('') }}
              className="flex items-center justify-center p-1.5 text-muted hover:text-text hover:bg-panel rounded-md transition-colors"
              title="Cancel"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        ) : (
          <>
            <button
              onClick={() => setShowCreateCollection(true)}
              title="Create collection"
              className="flex items-center gap-1 text-xs text-accent hover:text-accent2 transition-colors px-2 py-1.5 rounded-md hover:bg-accent-soft shrink-0"
            >
              <Icon name="collection" size={13} />
              <span className="hidden sm:inline">Collection</span>
            </button>
            <button
              onClick={openFullPage}
              title="Open full page library"
              className="flex items-center justify-center p-1.5 text-muted hover:text-text transition-colors rounded-md hover:bg-panel shrink-0"
            >
              <Icon name="external" size={14} />
            </button>
          </>
        )}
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
