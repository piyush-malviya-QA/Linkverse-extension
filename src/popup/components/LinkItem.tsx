import React, { memo } from 'react'
import {
  Archive, ArchiveRestore, Check, Circle, CircleCheck, Copy, ExternalLink, FolderInput,
  MoreHorizontal, Pencil, Pin, PinOff, Trash2, TriangleAlert, Bell,
} from 'lucide-react'
import type { Link, Collection } from '../../types/interfaces'
import { Favicon } from './ui/Favicon'
import { ProxiedImage } from './ProxiedImage'
import { useRefreshableImage } from '../hooks/useRefreshableImage'
import { IconButton } from './ui/Button'
import { Popover, MenuItem, MenuSeparator, MenuLabel } from './ui/Popover'
import { CollectionDot } from './CollectionSelect'
import { cx } from './ui/cx'
import { relativeTime } from '../lib/format'
import { isArchived, isUnread } from '../state/filters'

export interface LinkActions {
  open: (link: Link) => void
  copy: (link: Link) => void
  edit: (link: Link) => void
  togglePin: (link: Link) => void
  toggleRead: (link: Link) => void
  toggleArchive: (link: Link) => void
  move: (link: Link, collectionId: string | null) => void
  remove: (link: Link) => void
}

interface Props {
  link: Link
  collection?: Collection
  collections: Collection[]
  actions: LinkActions
  layout?: 'row' | 'card'
  compact?: boolean
  focused?: boolean
  selected?: boolean
  selectable?: boolean
  onToggleSelect?: (link: Link, shift: boolean) => void
  onFocus?: () => void
  draggable?: boolean
}

function LinkItemImpl({
  link, collection, collections, actions, layout = 'row', compact, focused, selected, selectable,
  onToggleSelect, onFocus, draggable,
}: Props) {
  const unread = isUnread(link)
  const archived = isArchived(link)
  const dead = link.status === 'dead'
  const tags = link.tags ?? []
  const reminder = link.resurfaceEnabled && !link.readAt && link.nextResurfaceAt
  const host = link.platform || link.domain

  const menu = (
    <Popover
      align="end"
      width={212}
      trigger={p => (
        <IconButton {...p} label="More actions" size="sm" tooltipAlign="end">
          <MoreHorizontal size={16} />
        </IconButton>
      )}
    >
      {close => (
        <>
          <MenuItem icon={<Pencil size={14} />} shortcut="E" onSelect={() => { close(); actions.edit(link) }}>Edit details</MenuItem>
          <MenuItem icon={<Copy size={14} />} shortcut="C" onSelect={() => { close(); actions.copy(link) }}>Copy link</MenuItem>
          <MenuItem icon={unread ? <CircleCheck size={14} /> : <Circle size={14} />} shortcut="R" onSelect={() => { close(); actions.toggleRead(link) }}>
            {unread ? 'Mark as read' : 'Mark as unread'}
          </MenuItem>
          <MenuItem icon={archived ? <ArchiveRestore size={14} /> : <Archive size={14} />} shortcut="A" onSelect={() => { close(); actions.toggleArchive(link) }}>
            {archived ? 'Move to inbox' : 'Archive'}
          </MenuItem>
          {collections.length > 0 && (
            <>
              <MenuSeparator />
              <MenuLabel>Move to</MenuLabel>
              <MenuItem icon={<FolderInput size={14} />} checked={!link.collectionId} onSelect={() => { close(); actions.move(link, null) }}>
                No collection
              </MenuItem>
              {collections.slice(0, 8).map(c => (
                <MenuItem key={c.id} icon={<CollectionDot color={c.color} />} checked={link.collectionId === c.id} onSelect={() => { close(); actions.move(link, c.id) }}>
                  {c.name}
                </MenuItem>
              ))}
            </>
          )}
          <MenuSeparator />
          <MenuItem icon={<Trash2 size={14} />} tone="danger" shortcut="⌫" onSelect={() => { close(); actions.remove(link) }}>Delete</MenuItem>
        </>
      )}
    </Popover>
  )

  const quickActions = (
    <div
      className={cx(
        'flex items-center gap-0.5 rounded-sm',
        layout === 'row' && 'absolute right-2 top-2 bg-surface-2 border border-line shadow-2 p-0.5',
        'opacity-0 translate-y-0.5 pointer-events-none transition duration-fast ease-out',
        'group-hover/link:opacity-100 group-hover/link:translate-y-0 group-hover/link:pointer-events-auto',
        'group-focus-within/link:opacity-100 group-focus-within/link:translate-y-0 group-focus-within/link:pointer-events-auto',
        focused && '!opacity-100 !translate-y-0 !pointer-events-auto',
      )}
    >
      <IconButton label={link.pinned ? 'Unpin' : 'Pin'} size="sm" shortcut="P" active={link.pinned} onClick={() => actions.togglePin(link)}>
        {link.pinned ? <PinOff size={14} /> : <Pin size={14} />}
      </IconButton>
      <IconButton label={unread ? 'Mark read' : 'Mark unread'} size="sm" shortcut="R" onClick={() => actions.toggleRead(link)}>
        {unread ? <CircleCheck size={14} /> : <Circle size={14} />}
      </IconButton>
      <IconButton label="Open in new tab" size="sm" shortcut="↵" onClick={() => actions.open(link)}>
        <ExternalLink size={14} />
      </IconButton>
      {menu}
    </div>
  )

  const meta = (
    <div className="flex items-center gap-1.5 min-w-0 text-2xs text-ink-3">
      {layout === 'card' || !link.image ? null : <Favicon domain={link.domain} favicon={link.favicon} size={12} mode="icon" />}
      <span className="truncate max-w-[45%]">{host}</span>
      <span aria-hidden>·</span>
      <time dateTime={link.createdAt} className="shrink-0 tabular-nums">{relativeTime(link.createdAt)}</time>
      {collection && (
        <>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1 min-w-0">
            <CollectionDot color={collection.color} className="!w-2 !h-2" />
            <span className="truncate">{collection.name}</span>
          </span>
        </>
      )}
    </div>
  )

  const badges = (
    <>
      {link.pinned && <Pin size={12} className="text-accent-bright shrink-0 fill-current" aria-label="Pinned" />}
      {dead && (
        <span className="inline-flex items-center gap-1 h-[18px] px-1.5 rounded-full bg-danger/15 text-danger text-[10px] font-semibold shrink-0">
          <TriangleAlert size={10} /> Broken
        </span>
      )}
      {reminder && <Bell size={12} className="text-warn shrink-0" aria-label={`Reminder ${relativeTime(link.nextResurfaceAt)}`} />}
    </>
  )

  const tagList = tags.length > 0 && !compact && (
    <div className="flex items-center gap-1 mt-1.5 min-w-0 overflow-hidden">
      {tags.slice(0, 3).map(t => (
        <span key={t} className="inline-flex items-center h-5 px-1.5 rounded-[6px] bg-surface-3 text-ink-2 text-2xs font-medium truncate max-w-[110px]">
          #{t}
        </span>
      ))}
      {tags.length > 3 && <span className="text-2xs text-ink-3">+{tags.length - 3}</span>}
    </div>
  )

  const checkbox = selectable && (
    <button
      type="button"
      role="checkbox"
      aria-checked={!!selected}
      aria-label={selected ? 'Deselect' : 'Select'}
      onClick={e => { e.stopPropagation(); onToggleSelect?.(link, e.shiftKey) }}
      className={cx(
        'w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center shrink-0 transition',
        selected ? 'bg-accent border-accent text-on-accent' : 'border-line-strong bg-surface hover:border-accent',
        layout === 'card' && 'absolute top-2.5 left-2.5 z-10 shadow-2',
        !selected && 'opacity-0 group-hover/link:opacity-100 group-focus-within/link:opacity-100',
        selected && '!opacity-100',
      )}
    >
      {selected && <Check size={12} strokeWidth={3} />}
    </button>
  )

  const onDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/x-linkverse-link', link.id)
    e.dataTransfer.setData('text/uri-list', link.url)
    e.dataTransfer.effectAllowed = 'copyMove'
  }

  if (layout === 'card') {
    return (
      <article
        data-link-id={link.id}
        draggable={draggable}
        onDragStart={draggable ? onDragStart : undefined}
        onMouseEnter={onFocus}
        className={cx(
          'group/link relative flex flex-col rounded-lg bg-surface border overflow-hidden',
          'transition-[border-color,box-shadow,transform] duration-base ease-out hover:-translate-y-0.5 hover:shadow-2',
          selected ? 'border-accent ring-2 ring-accent/30' : focused ? 'border-line-strong shadow-2' : 'border-line hover:border-line-strong',
          archived && 'opacity-70',
        )}
      >
        {checkbox}
        <button type="button" onClick={() => actions.open(link)} className="block text-left" aria-label={`Open ${link.title}`}>
          <div className="relative aspect-[1.91/1] bg-surface-3 overflow-hidden">
            <Cover link={link} />
            {unread && <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-accent ring-2 ring-surface" aria-label="Unread" />}
          </div>
        </button>
        <div className="flex flex-col flex-1 p-3 gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <Favicon domain={link.domain} favicon={link.favicon} size={14} mode="icon" />
            {meta}
          </div>
          {/* Fixed-height text block: social captions can be thousands of chars,
              and one long card would stretch its whole grid row. */}
          <h3 title={link.title} className="text-sm font-semibold text-ink leading-snug line-clamp-2 break-words min-h-[2lh]">
            {link.title}
          </h3>
          {!compact && (
            <p className="text-xs text-ink-2 leading-snug line-clamp-2 break-words min-h-[2lh]">{link.description}</p>
          )}
          <div className="flex items-center gap-1.5 mt-auto pt-1.5 min-h-[28px]">
            <div className="flex items-center gap-1.5 flex-1 min-w-0">{badges}{tagList && <div className="-mt-1.5 min-w-0">{tagList}</div>}</div>
            {quickActions}
          </div>
        </div>
      </article>
    )
  }

  return (
    <article
      data-link-id={link.id}
      draggable={draggable}
      onDragStart={draggable ? onDragStart : undefined}
      onMouseEnter={onFocus}
      className={cx(
        'group/link relative flex items-start gap-3 rounded-md px-2.5 transition-colors duration-fast',
        compact ? 'py-1.5' : 'py-2.5',
        selected ? 'bg-accent/10' : focused ? 'bg-surface-3' : 'hover:bg-surface-3/70',
        archived && 'opacity-70',
      )}
    >
      {selectable && <div className="self-center">{checkbox}</div>}
      <button
        type="button"
        onClick={() => actions.open(link)}
        className="relative shrink-0 rounded-sm"
        aria-label={`Open ${link.title}`}
        tabIndex={-1}
      >
        <Favicon domain={link.domain} favicon={link.favicon} image={link.image} linkId={link.id} imageExpiresAt={link.imageExpiresAt} size={compact ? 28 : 40} />
        {unread && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-bg" aria-label="Unread" />}
      </button>
      <button
        type="button"
        onClick={() => actions.open(link)}
        onFocus={onFocus}
        className="flex-1 min-w-0 text-left outline-none rounded-sm focus-visible:ring-2 focus-visible:ring-accent"
      >
        <div className="flex items-start gap-1.5">
          <h3 className={cx('flex-1 min-w-0 text-sm leading-snug text-ink', compact ? 'truncate' : 'line-clamp-2', unread ? 'font-semibold' : 'font-medium')}>
            {link.title}
          </h3>
          {badges}
        </div>
        <div className="mt-0.5">{meta}</div>
        {tagList}
      </button>
      {quickActions}
    </article>
  )
}

function Cover({ link }: { link: Link }) {
  const { src, onError } = useRefreshableImage(link)
  if (src) {
    return (
      <ProxiedImage
        src={src}
        alt=""
        onError={onError}
        className="w-full h-full object-cover transition-transform duration-base ease-out group-hover/link:scale-[1.03]"
      />
    )
  }
  return (
    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-accent/20 via-accent/5 to-transparent">
      <Favicon domain={link.domain} favicon={link.favicon} size={44} mode="icon" className="shadow-2" />
    </div>
  )
}

export const LinkItem = memo(LinkItemImpl)
