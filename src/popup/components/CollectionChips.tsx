import React from 'react'
import type { Collection } from '../../types/interfaces'

interface Props {
  collections: Collection[]
  activeId: string | null
  onChange: (id: string | null) => void
}

export function CollectionChips({ collections, activeId, onChange }: Props) {
  return (
    <div className="flex gap-1.5 px-3 py-2 overflow-x-auto shrink-0 scrollbar-none">
      <button
        onClick={() => onChange(null)}
        className={`shrink-0 px-2.5 py-1 text-xs rounded-full transition-colors ${
          activeId === null
            ? 'bg-accent text-white'
            : 'bg-panel text-muted hover:bg-line'
        }`}
      >
        All
      </button>
      {collections.map(col => (
        <button
          key={col.id}
          onClick={() => onChange(activeId === col.id ? null : col.id)}
          className={`shrink-0 px-2.5 py-1 text-xs rounded-full transition-colors ${
            activeId === col.id
              ? 'bg-accent text-white'
              : 'bg-panel text-muted hover:bg-line'
          }`}
        >
          {col.name}
        </button>
      ))}
    </div>
  )
}
