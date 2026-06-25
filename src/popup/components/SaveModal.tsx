import React from 'react'
import type { AnalysisResult } from '../../background/analyze'
import type { Collection } from '../../types/interfaces'
import { PreviewCard } from './PreviewCard'
import { TagInput } from './TagInput'
import { CollectionPicker } from './CollectionPicker'
import { Button } from './Button'
import { Icon } from './Icon'

type ModalPhase = 'analyzing' | 'preview' | 'saving' | 'saved' | 'duplicate' | 'error'

interface Props {
  phase: ModalPhase
  result: AnalysisResult | null
  tags: string[]
  collectionId: string | null
  collections: Collection[]
  error: string | null
  onTagsChange: (tags: string[]) => void
  onCollectionChange: (id: string | null) => void
  onCreateCollection: () => void
  onSave: () => void
  onClose: () => void
}

export function SaveModal({
  phase,
  result,
  tags,
  collectionId,
  collections,
  error,
  onTagsChange,
  onCollectionChange,
  onCreateCollection,
  onSave,
  onClose,
}: Props) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-[#1C1729] rounded-xl shadow-xl w-full max-w-sm max-h-[80vh] overflow-y-auto">
        {phase === 'analyzing' && (
          <div className="p-4">
            <PreviewCard result={{} as AnalysisResult} loading />
          </div>
        )}

        {(phase === 'preview' || phase === 'saving') && result && (
          <>
            <PreviewCard result={result} />

            {result.status !== 'ok' && (
              <div className="mx-4 px-3 py-2 text-xs rounded-md bg-[rgba(251,191,36,0.12)] text-[#FBBF24] border border-[rgba(251,191,36,0.25)] flex items-center gap-1.5">
                <Icon name="error" size={12} />
                {result.status === 'dead' && 'This link may be dead'}
                {result.isAuthGated && 'Login required to view'}
              </div>
            )}

            <div className="px-4 pb-3 flex flex-col gap-2">
              <TagInput value={tags} onChange={onTagsChange} />
              <CollectionPicker collections={collections} value={collectionId} onChange={onCollectionChange} onCreateNew={onCreateCollection} />
            </div>

            <div className="flex items-center justify-end gap-2 px-4 pb-4">
              <Button variant="ghost" onClick={onClose}>Cancel</Button>
              <Button onClick={onSave} disabled={phase === 'saving'}>
                {phase === 'saving' ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </>
        )}

        {phase === 'error' && (
          <div className="p-6 text-center">
            <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-[rgba(248,113,122,0.12)] flex items-center justify-center text-danger">
              <Icon name="error" size={24} />
            </div>
            <p className="text-sm font-medium text-danger">Could not save</p>
            <p className="text-xs text-muted mt-1 mb-4">{error}</p>
            <Button variant="ghost" onClick={onClose}>Close</Button>
          </div>
        )}
      </div>
    </div>
  )
}
