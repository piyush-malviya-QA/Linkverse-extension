import React, { useState, KeyboardEvent } from 'react'
import { Icon } from './Icon'

interface Props {
  value: string[]
  onChange: (tags: string[]) => void
}

export function TagInput({ value, onChange }: Props) {
  const [input, setInput] = useState('')

  function addTag(raw: string) {
    const tag = raw.trim().toLowerCase().replace(/\s+/g, '-')
    if (tag && !value.includes(tag)) onChange([...value, tag])
    setInput('')
  }

  function handleKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      addTag(input)
    }
    if (e.key === 'Backspace' && !input && value.length > 0) {
      onChange(value.slice(0, -1))
    }
  }

  function removeTag(tag: string) {
    onChange(value.filter(t => t !== tag))
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-canvas focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/20 min-h-[40px]">
      {value.map(tag => (
        <span key={tag} className="inline-flex items-center gap-1 bg-accent-soft text-accent text-xs px-2 py-1 rounded-md">
          <Icon name="tag" size={10} />
          {tag}
          <button onClick={() => removeTag(tag)} className="ml-0.5 text-muted hover:text-text leading-none p-0.5 rounded hover:bg-accent/10">
            <Icon name="close" size={10} />
          </button>
        </span>
      ))}
      <input
        value={input}
        onChange={e => setInput(e.target.value)}
        onKeyDown={handleKey}
        onBlur={() => { if (input.trim()) addTag(input) }}
        placeholder={value.length === 0 ? 'Add tags…' : ''}
        className="flex-1 min-w-[80px] text-sm bg-transparent outline-none text-text placeholder:text-faint"
      />
    </div>
  )
}
