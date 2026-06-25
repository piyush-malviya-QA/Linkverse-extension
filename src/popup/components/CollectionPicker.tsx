import React from 'react'
import type { Collection } from '../../types/interfaces'

interface Props {
  collections: Collection[]
  value: string | null
  onChange: (id: string | null) => void
  // When provided, a "+ New collection" option is shown; picking it opens the
  // create-collection modal instead of changing the selection.
  onCreateNew?: () => void
}

const CREATE_SENTINEL = '__create_new_collection__'

export function CollectionPicker({ collections, value, onChange, onCreateNew }: Props) {
  return (
    <select
      value={value ?? ''}
      onChange={e => {
        if (e.target.value === CREATE_SENTINEL) {
          onCreateNew?.()
          return
        }
        onChange(e.target.value || null)
      }}
      className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-line bg-canvas text-text focus:outline-none focus:border-accent"
    >
      <option value="">{collections.length === 0 ? 'No collections' : 'No collection'}</option>
      {collections.map(col => (
        <option key={col.id} value={col.id}>{col.name}</option>
      ))}
      {onCreateNew && <option value={CREATE_SENTINEL}>+ New collection…</option>}
    </select>
  )
}
