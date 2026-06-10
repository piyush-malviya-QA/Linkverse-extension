import React from 'react'
import type { AnalysisResult } from '../../background/analyze'
import { ProxiedImage } from './ProxiedImage'

interface Props {
  result: AnalysisResult
  loading?: boolean
}

export function PreviewCard({ result, loading }: Props) {
  if (loading) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <div className="h-4 bg-panel rounded animate-pulse w-3/4" />
        <div className="h-3 bg-panel rounded animate-pulse w-full" />
        <div className="h-3 bg-panel rounded animate-pulse w-2/3" />
      </div>
    )
  }

  return (
    <div className="flex gap-3 p-4">
      {result.image && (
        <ProxiedImage
          src={result.image}
          alt=""
          className="w-16 h-12 object-cover rounded-md shrink-0"
        />
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-1">
          {result.favicon && (
            <ProxiedImage src={result.favicon} alt="" className="w-4 h-4 shrink-0" />
          )}
          <span className="text-xs text-muted truncate">
            {result.platform || result.domain}
          </span>
        </div>
        <p className="text-sm font-medium text-text leading-snug line-clamp-2">
          {result.title}
        </p>
        {result.description && (
          <p className="text-xs text-muted mt-1 line-clamp-2 leading-relaxed">
            {result.description}
          </p>
        )}
      </div>
    </div>
  )
}
