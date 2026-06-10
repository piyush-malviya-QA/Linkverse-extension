import React from 'react'

interface Props {
  value: string
  onChange: (query: string) => void
}

export function SearchBar({ value, onChange }: Props) {
  return (
    <div className="relative px-3 py-2">
      <svg
        className="absolute left-5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-faint pointer-events-none"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="Search links..."
        className="w-full pl-7 pr-7 py-1.5 text-xs rounded-lg border border-line bg-canvas text-text placeholder:text-faint focus:outline-none focus:border-accent"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          className="absolute right-5 top-1/2 -translate-y-1/2 text-faint hover:text-muted text-sm leading-none"
        >
          ×
        </button>
      )}
    </div>
  )
}
