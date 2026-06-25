import React from 'react'

interface Props {
  children: React.ReactNode
  onClick?: () => void
  variant?: 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  className?: string
  style?: React.CSSProperties
  type?: 'button' | 'submit'
}

export function Button({ children, onClick, variant = 'primary', disabled, className = '', style, type = 'button' }: Props) {
  const base = 'inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed px-3 py-1.5'
  const variants = {
    primary: 'bg-accent text-white hover:bg-accent2 focus:ring-accent',
    ghost: 'text-muted hover:bg-panel hover:text-text focus:ring-line',
    danger: 'bg-danger text-white hover:opacity-90 focus:ring-danger',
  }
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${variants[variant]} ${className}`}
      style={style}
    >
      {children}
    </button>
  )
}
