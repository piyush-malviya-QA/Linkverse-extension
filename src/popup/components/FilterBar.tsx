import React from 'react'
import { Icon } from './Icon'
import type { Collection } from '../../types/interfaces'

interface Props {
  searchQuery: string
  onSearchChange: (query: string) => void
  domains: string[]
  activeDomain: string | null
  onDomainChange: (domain: string | null) => void
  tags: string[]
  activeTag: string | null
  onTagChange: (tag: string | null) => void
  collections: Collection[]
  activeCollection: string | null
  onCollectionChange: (id: string | null) => void
}

export function FilterBar({
  searchQuery,
  onSearchChange,
  domains,
  activeDomain,
  onDomainChange,
  tags,
  activeTag,
  onTagChange,
  collections,
  activeCollection,
  onCollectionChange,
}: Props) {
  const hasFilters = activeDomain || activeTag || activeCollection || searchQuery

  return (
    <div className="flex flex-col gap-2 px-4 py-3 border-b border-line">
      {/* Top row: Search + clear */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-faint">
            <Icon name="search" size={14} />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={e => onSearchChange(e.target.value)}
            placeholder="Search links..."
            className="w-full pl-8 pr-8 py-2 text-sm rounded-lg border border-line bg-canvas text-text placeholder:text-faint focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/20"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-faint hover:text-muted transition-colors"
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </div>
        {hasFilters && (
          <button
            onClick={() => {
              onSearchChange('')
              onDomainChange(null)
              onTagChange(null)
              onCollectionChange(null)
            }}
            className="shrink-0 text-xs text-accent hover:text-accent2 px-2 py-1.5 rounded-md hover:bg-accent-soft transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      {/* Bottom row: Filter dropdowns */}
      <div className="flex items-center gap-2">
        {/* Domain filter */}
        <div className="flex-1 min-w-0">
          <select
            value={activeDomain ?? ''}
            onChange={e => onDomainChange(e.target.value || null)}
            className="w-full text-xs px-2.5 py-2 rounded-lg border border-line bg-canvas text-text focus:outline-none focus:border-accent"
            title="Filter by domain"
          >
            <option value="">All domains</option>
            {domains.map(d => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        {/* Tag filter */}
        <div className="flex-1 min-w-0">
          <select
            value={activeTag ?? ''}
            onChange={e => onTagChange(e.target.value || null)}
            className="w-full text-xs px-2.5 py-2 rounded-lg border border-line bg-canvas text-text focus:outline-none focus:border-accent"
            title="Filter by tag"
          >
            <option value="">All tags</option>
            {tags.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        {/* Collection filter */}
        <div className="flex-1 min-w-0">
          <select
            value={activeCollection ?? ''}
            onChange={e => onCollectionChange(e.target.value || null)}
            className="w-full text-xs px-2.5 py-2 rounded-lg border border-line bg-canvas text-text focus:outline-none focus:border-accent"
            title="Filter by collection"
          >
            <option value="">All collections</option>
            {collections.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}
