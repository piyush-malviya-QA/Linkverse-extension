import React, { useState } from 'react'
import type { Collection } from '../../types/interfaces'
import { Dialog } from './ui/Dialog'
import { Button } from './ui/Button'
import { Field, Input } from './ui/Input'
import { COLLECTION_SWATCHES } from '../../styles/tokens'
import { cx } from './ui/cx'
import { toErrorMessage } from '../lib/api'

interface Props {
  open: boolean
  onClose: () => void
  onCreate: (name: string) => Promise<Collection>
  onRecolor: (id: string, color: string) => Promise<void>
  onCreated?: (c: Collection) => void
  variant?: 'center' | 'sheet'
}

export function CreateCollectionDialog({ open, onClose, onCreate, onRecolor, onCreated, variant = 'center' }: Props) {
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(COLLECTION_SWATCHES[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    const n = name.trim()
    if (!n || busy) return
    setBusy(true)
    setError(null)
    try {
      const col = await onCreate(n)
      await onRecolor(col.id, color)
      onCreated?.({ ...col, color })
      setName('')
      onClose()
    } catch (err) {
      setError(toErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant={variant}
      size="sm"
      title="New collection"
      description="Group related links together. Syncs to all your devices."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy} disabled={!name.trim()}>Create</Button></>}
    >
      <form onSubmit={e => { e.preventDefault(); submit() }} className="flex flex-col gap-4 pt-1">
        <Field label="Name" error={error}>
          <Input data-autofocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Design inspiration" maxLength={60} />
        </Field>
        <Field label="Colour">
          <div className="flex items-center gap-2" role="radiogroup" aria-label="Colour">
            {COLLECTION_SWATCHES.map(c => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                onClick={() => setColor(c)}
                className={cx('w-6 h-6 rounded-full transition-transform duration-fast hover:scale-110', color === c && 'ring-2 ring-offset-2 ring-offset-surface-2 ring-ink/60 scale-110')}
                style={{ background: c }}
              />
            ))}
          </div>
        </Field>
      </form>
    </Dialog>
  )
}
