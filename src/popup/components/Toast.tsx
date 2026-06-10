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

  const bg = type === 'success' ? 'bg-green-600' : 'bg-danger'
  return (
    <div className={`fixed bottom-4 left-4 right-4 z-50 ${bg} text-white text-sm px-4 py-3 rounded-lg shadow-lg flex items-center gap-2`}>
      <Icon name={type === 'success' ? 'check' : 'error'} size={16} />
      <span>{message}</span>
    </div>
  )
}
