import React, { useEffect, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { Link } from '../../types/interfaces'
import { cx } from './ui/cx'

interface Props {
  links: Link[]
  focusedIndex: number
  renderItem: (link: Link, index: number) => React.ReactNode
  estimate?: number
  className?: string
  header?: React.ReactNode
  scrollRef?: React.MutableRefObject<HTMLDivElement | null>
}

/** Windowed list for large libraries; rows are measured, so variable heights
 * (tags, 1-2 line titles) are fine. Keeps the keyboard-focused row in view. */
export function LinkList({ links, focusedIndex, renderItem, estimate = 68, className, header, scrollRef }: Props) {
  const parent = useRef<HTMLDivElement | null>(null)
  const v = useVirtualizer({
    count: links.length,
    getScrollElement: () => parent.current,
    estimateSize: () => estimate,
    overscan: 8,
    getItemKey: i => links[i].id,
  })

  useEffect(() => {
    if (focusedIndex >= 0 && focusedIndex < links.length) v.scrollToIndex(focusedIndex, { align: 'auto' })
  }, [focusedIndex, links.length, v])

  return (
    <div
      ref={el => { parent.current = el; if (scrollRef) scrollRef.current = el }}
      className={cx('overflow-y-auto min-h-0', className)}
      role="feed"
      aria-busy={false}
      aria-label="Saved links"
    >
      {header}
      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
        {v.getVirtualItems().map(item => (
          <div
            key={item.key}
            data-index={item.index}
            ref={v.measureElement}
            className="absolute left-0 right-0"
            style={{ transform: `translateY(${item.start}px)` }}
          >
            {renderItem(links[item.index], item.index)}
          </div>
        ))}
      </div>
    </div>
  )
}
