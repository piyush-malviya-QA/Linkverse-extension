import React from 'react'
import { Button } from './Button'
import { Icon } from './Icon'

interface Props {
  onSave: () => void
}

export function EmptyState({ onSave }: Props) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="w-16 h-16 rounded-full bg-accent-soft flex items-center justify-center mb-4 text-accent">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
        </svg>
      </div>
      <p className="text-base font-medium text-text mb-1">No saved links yet</p>
      <p className="text-sm text-muted mb-6">Save the current page to get started</p>
      <Button onClick={onSave} className="flex items-center gap-2">
        <Icon name="plus" size={14} />
        Save Current Page
      </Button>
    </div>
  )
}
