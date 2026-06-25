import React, { useState } from 'react'
import type { Link, Collection } from '../../types/interfaces'
import { TagInput } from './TagInput'
import { CollectionPicker } from './CollectionPicker'
import { Button } from './Button'
import { Icon } from './Icon'
import { ProxiedImage } from './ProxiedImage'

interface Props {
  link: Link
  collections: Collection[]
  onUpdate: (id: string, tags: string[], collectionId: string | null) => void
  onDelete: (id: string) => void
  onRequestCreateCollection: (onCreated: (col: Collection) => void) => void
}

export function LinkCard({ link, collections, onUpdate, onDelete, onRequestCreateCollection }: Props) {
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editTags, setEditTags] = useState<string[]>(link.tags ?? [])
  const [editCollectionId, setEditCollectionId] = useState<string | null>(link.collectionId ?? null)

  function handleSaveEdit() {
    onUpdate(link.id, editTags, editCollectionId)
    setEditing(false)
  }

  function handleCancelEdit() {
    setEditTags(link.tags ?? [])
    setEditCollectionId(link.collectionId ?? null)
    setEditing(false)
  }

  function handleCopy() {
    navigator.clipboard.writeText(link.url).catch(() => {})
  }

  function handleOpen() {
    chrome.tabs.create({ url: link.url, active: false })
  }

  if (deleting) {
    return (
      <div className="p-4 bg-canvas border border-danger/30 rounded-lg">
        <p className="text-sm text-text mb-3">
          Remove <span className="font-medium">"{link.title}"</span>?
        </p>
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={() => setDeleting(false)} className="!text-sm !px-3 !py-1.5">
            Cancel
          </Button>
          <Button variant="danger" onClick={() => onDelete(link.id)} className="!text-sm !px-3 !py-1.5">
            <Icon name="delete" size={13} className="mr-1" />
            Delete
          </Button>
        </div>
      </div>
    )
  }

  if (editing) {
    return (
      <div className="p-4 bg-canvas border-2 border-accent rounded-lg flex flex-col gap-3">
        {/* Full preview in edit mode */}
        <div className="flex gap-3">
          {(link.image || link.favicon) && (
            <ProxiedImage
              src={(link.image || link.favicon)!}
              alt=""
              className="w-14 h-11 object-cover rounded-md shrink-0"
            />
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 mb-0.5">
              {link.favicon && (
                <ProxiedImage src={link.favicon} alt="" className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="text-xs text-muted truncate">
                {link.platform || link.domain}
              </span>
            </div>
            <p className="text-sm font-medium text-text leading-snug line-clamp-2">{link.title}</p>
            {link.description && (
              <p className="text-xs text-muted mt-0.5 line-clamp-2 leading-relaxed">{link.description}</p>
            )}
          </div>
        </div>

        {/* Editable fields */}
        <div className="flex flex-col gap-2">
          <TagInput value={editTags} onChange={setEditTags} />
          <CollectionPicker
            collections={collections}
            value={editCollectionId}
            onChange={setEditCollectionId}
            onCreateNew={() => onRequestCreateCollection((col) => setEditCollectionId(col.id))}
          />
        </div>

        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={handleCancelEdit} className="!text-sm !px-3 !py-1.5">
            Cancel
          </Button>
          <Button onClick={handleSaveEdit} className="!text-sm !px-3 !py-1.5">
            <Icon name="check" size={13} className="mr-1" />
            Save
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 bg-canvas border border-line rounded-lg hover:border-muted transition-colors">
      <div className="flex gap-3">
        {(link.image || link.favicon) && (
          <ProxiedImage
              src={(link.image || link.favicon)!}
              alt=""
              className="w-14 h-11 object-cover rounded-md shrink-0"
            />
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 mb-1">
            {link.favicon && (
              <ProxiedImage src={link.favicon} alt="" className="w-4 h-4 shrink-0" />
            )}
            <span className="text-xs text-muted truncate">{link.platform || link.domain}</span>
          </div>
          <p className="text-sm font-medium text-text leading-snug line-clamp-2">{link.title}</p>
        </div>
      </div>

      {(link.tags && link.tags.length > 0) && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {link.tags.map(tag => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 bg-accent-soft text-accent text-xs px-2 py-1 rounded-md cursor-pointer hover:opacity-80 transition-opacity"
              onClick={() => {
                setEditTags(link.tags ?? [])
                setEditCollectionId(link.collectionId ?? null)
                setEditing(true)
              }}
            >
              <Icon name="tag" size={10} />
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1 mt-3 pt-2 border-t border-line">
        <button
          onClick={handleCopy}
          title="Copy URL"
          className="flex items-center gap-1 text-faint hover:text-muted transition-colors text-xs px-2 py-1.5 rounded-md hover:bg-panel"
        >
          <Icon name="copy" size={13} />
          <span className="hidden sm:inline">Copy</span>
        </button>
        <button
          onClick={handleOpen}
          title="Open in new tab"
          className="flex items-center gap-1 text-faint hover:text-muted transition-colors text-xs px-2 py-1.5 rounded-md hover:bg-panel"
        >
          <Icon name="open" size={13} />
          <span className="hidden sm:inline">Open</span>
        </button>
        <button
          onClick={() => {
            setEditTags(link.tags ?? [])
            setEditCollectionId(link.collectionId ?? null)
            setEditing(true)
          }}
          title="Edit"
          className="flex items-center gap-1 text-faint hover:text-muted transition-colors text-xs px-2 py-1.5 rounded-md hover:bg-panel"
        >
          <Icon name="edit" size={13} />
          <span className="hidden sm:inline">Edit</span>
        </button>
        <div className="flex-1" />
        <button
          onClick={() => setDeleting(true)}
          title="Delete"
          className="flex items-center gap-1 text-faint hover:text-danger transition-colors text-xs px-2 py-1.5 rounded-md hover:bg-[rgba(248,113,122,0.12)]"
        >
          <Icon name="delete" size={13} />
          <span className="hidden sm:inline">Delete</span>
        </button>
      </div>
    </div>
  )
}
