import React, { useEffect, useRef, useState } from 'react'
import { Archive, Bell, ExternalLink, Pin, Trash2 } from 'lucide-react'
import type { Link, Collection } from '../../types/interfaces'
import type { LinkPatch } from '../../shared/messages'
import { Dialog } from './ui/Dialog'
import { Button } from './ui/Button'
import { Field, Input } from './ui/Input'
import { Chip } from './ui/Chip'
import { SegmentedControl } from './ui/SegmentedControl'
import { Favicon } from './ui/Favicon'
import { TagInput } from './TagInput'
import { CollectionSelect } from './CollectionSelect'
import { relativeTime, reminderPatch, type ReminderChoice } from '../lib/format'

interface Props {
  link: Link | null
  collections: Collection[]
  tagSuggestions: string[]
  variant: 'sheet' | 'drawer'
  onClose: () => void
  onSave: (id: string, patch: LinkPatch) => void
  onDelete: (link: Link) => void
  onCreateCollection: (name: string) => Promise<Collection>
}

type Reminder = ReminderChoice | 'none'

export function LinkEditor({ link, collections, tagSuggestions, variant, onClose, onSave, onDelete, onCreateCollection }: Props) {
  const [title, setTitle] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [collectionId, setCollectionId] = useState<string | null>(null)
  const [pinned, setPinned] = useState(false)
  const [archived, setArchived] = useState(false)
  const [reminder, setReminder] = useState<Reminder>('none')
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!link) return
    setTitle(link.title)
    setTags(link.tags ?? [])
    setCollectionId(link.collectionId ?? null)
    setPinned(!!link.pinned)
    setArchived(link.state === 'archived')
    setReminder(link.resurfaceEnabled && !link.readAt && link.reminderChoice ? (link.reminderChoice as ReminderChoice) : 'none')
  }, [link])

  if (!link) return null

  const initialReminder: Reminder =
    link.resurfaceEnabled && !link.readAt && link.reminderChoice ? (link.reminderChoice as ReminderChoice) : 'none'

  function submit() {
    if (!link) return
    const patch: LinkPatch = {}
    if (title.trim() && title.trim() !== link.title) patch.title = title.trim()
    if (JSON.stringify(tags) !== JSON.stringify(link.tags ?? [])) patch.tags = tags
    if (collectionId !== (link.collectionId ?? null)) patch.collectionId = collectionId
    if (pinned !== !!link.pinned) patch.pinned = pinned
    if (archived !== (link.state === 'archived')) patch.state = archived ? 'archived' : 'unread'
    if (reminder !== initialReminder) Object.assign(patch, reminderPatch(reminder === 'none' ? null : reminder))
    if (Object.keys(patch).length) onSave(link.id, patch)
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      variant={variant}
      title="Edit link"
      initialFocus={titleRef as React.RefObject<HTMLElement>}
      footer={
        <>
          <Button variant="danger-ghost" size="md" icon={<Trash2 size={14} />} onClick={() => { onDelete(link); onClose() }} className="mr-auto">
            Delete
          </Button>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>Save changes</Button>
        </>
      }
    >
      <form
        onSubmit={e => { e.preventDefault(); submit() }}
        onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); submit() } }}
        className="flex flex-col gap-4"
      >
        <a
          href={link.url}
          target="_blank"
          rel="noreferrer"
          className="group flex items-center gap-3 p-2.5 rounded-md bg-surface border border-line hover:border-line-strong transition-colors"
        >
          <Favicon domain={link.domain} favicon={link.favicon} image={link.image} size={44} />
          <div className="flex-1 min-w-0">
            <p className="text-2xs text-ink-3 truncate">{link.url}</p>
            <p className="text-2xs text-ink-3 mt-0.5">Saved {relativeTime(link.createdAt)}{link.readAt ? ` · read ${relativeTime(link.readAt)}` : ''}</p>
          </div>
          <ExternalLink size={14} className="text-ink-3 group-hover:text-ink shrink-0" />
        </a>

        <Field label="Title" htmlFor="lv-edit-title">
          <Input id="lv-edit-title" ref={titleRef} value={title} onChange={e => setTitle(e.target.value)} maxLength={300} />
        </Field>

        <Field label="Tags" hint="Enter or comma to add · ⌘↵ to save">
          <TagInput value={tags} onChange={setTags} suggestions={tagSuggestions} onSubmit={submit} />
        </Field>

        <Field label="Collection">
          <CollectionSelect collections={collections} value={collectionId} onChange={setCollectionId} onCreate={onCreateCollection} />
        </Field>

        <Field label="Remind me" hint={reminder !== 'none' ? 'Resurfaces in the Linkverse app on this schedule.' : undefined}>
          <SegmentedControl<Reminder>
            label="Reminder"
            fill
            value={reminder}
            onChange={setReminder}
            options={[
              { value: 'none', label: 'Off' },
              { value: 'tomorrow', label: 'Tomorrow', icon: reminder === 'tomorrow' ? <Bell size={12} /> : undefined },
              { value: '1week', label: '1 week' },
              { value: '1month', label: '1 month' },
            ]}
          />
        </Field>

        <div className="flex items-center gap-2">
          <Chip selected={pinned} onClick={() => setPinned(p => !p)} icon={<Pin size={12} />}>Pinned</Chip>
          <Chip selected={archived} onClick={() => setArchived(a => !a)} icon={<Archive size={12} />}>Archived</Chip>
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}
