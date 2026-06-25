import React, { useEffect } from 'react'
import { Icon } from './Icon'

interface Props {
  message: string
  type?: 'success' | 'error'
  onDismiss: () => void
}

export function Toast({ message, type = 'success', onDismiss }: Props) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 3000)
    return () => clearTimeout(timer)
  }, [onDismiss])

  const bg = type === 'success' ? 'bg-[rgba(52,211,153,0.20)] border border-[rgba(52,211,153,0.40)]' : 'bg-[rgba(248,113,122,0.20)] border border-[rgba(248,113,122,0.40)]'
  return (
    <div className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md ${bg} text-text text-sm px-4 py-3 rounded-lg shadow-lg flex items-center gap-2`}>
      <Icon name={type === 'success' ? 'check' : 'error'} size={16} />
      <span>{message}</span>
    </div>
  )
}
