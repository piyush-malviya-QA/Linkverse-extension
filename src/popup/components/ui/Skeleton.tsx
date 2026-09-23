import React from 'react'
import { cx } from './cx'

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton rounded-[6px]', className)} aria-hidden />
}

export function LinkSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-1 p-2" aria-busy="true" aria-label="Loading links">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex gap-3 p-2.5">
          <Skeleton className="w-10 h-10 !rounded-sm shrink-0" />
          <div className="flex-1 flex flex-col gap-2 pt-0.5">
            <Skeleton className="h-3.5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        </div>
      ))}
    </div>
  )
}
