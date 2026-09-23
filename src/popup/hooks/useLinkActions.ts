import { useMemo } from 'react'
import type { Link } from '../../types/interfaces'
import type { Library } from '../state/useLibrary'
import type { LinkActions } from '../components/LinkItem'
import { isArchived, isUnread } from '../state/filters'
import { useToast } from '../components/ui/Toast'

export function useLinkActions(library: Library, opts: { openInBackground: boolean; onEdit: (l: Link) => void }): LinkActions {
  const toast = useToast()
  const { patch, remove } = library
  const { openInBackground, onEdit } = opts

  return useMemo<LinkActions>(() => ({
    open: (link) => {
      chrome.tabs.create({ url: link.url, active: !openInBackground })
      // Opening counts as reading it (clears the unread dot, stops resurfacing).
      if (isUnread(link)) patch(link.id, { readAt: new Date().toISOString() })
    },
    copy: (link) => {
      navigator.clipboard.writeText(link.url)
        .then(() => toast({ message: 'Link copied', tone: 'info' }))
        .catch(() => toast({ message: 'Couldn’t copy', tone: 'error' }))
    },
    edit: onEdit,
    togglePin: (link) => patch(link.id, { pinned: !link.pinned }, link.pinned ? 'Unpinned' : 'Pinned'),
    toggleRead: (link) => patch(link.id, { readAt: isUnread(link) ? new Date().toISOString() : null }),
    toggleArchive: (link) => {
      const archiving = !isArchived(link)
      patch(link.id, { state: archiving ? 'archived' : 'unread' })
      toast({
        message: archiving ? 'Archived' : 'Moved to inbox',
        action: { label: 'Undo', onClick: () => patch(link.id, { state: archiving ? 'unread' : 'archived' }) },
      })
    },
    move: (link, collectionId) => patch(link.id, { collectionId }, 'Moved'),
    remove: (link) => remove([link.id]),
  }), [patch, remove, toast, openInBackground, onEdit])
}
