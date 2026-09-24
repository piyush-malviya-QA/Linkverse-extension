import React, { useEffect, useRef, useState } from 'react'
import type { SyncAccess } from '../../background/sync/access'
import { SYNC_NOTICE, SYNC_NOTICE_VERSION, preCheckoutConsentKey } from '../../shared/supabaseConfig'
import { sendMessage } from '../lib/api'
import { Dialog } from './ui/Dialog'
import { Button } from './ui/Button'

// The two sync decisions the user has to make:
//
//  1. Pro but no storage consent yet → "Turn on sync?" with the storage
//     notice. Nothing is uploaded until they accept. If they accepted the same
//     notice right before opening checkout in this browser, that counts and
//     sync turns on without asking twice.
//  2. Not syncing (Free, or Pro lapsed) but the account still has data on our
//     servers → sync is off, this browser keeps its copy; offer to delete the
//     server copy (anything newer on the server is downloaded here first).

export const CONSENT_DETAIL =
  'Your whole library, including links you saved before upgrading, will be uploaded. You can delete the copy on our servers at any time in Settings → Account.'

const consentDismissedKey = (userId: string) => `lv-consent-dismissed-${userId}`
const cloudPromptDismissedKey = (userId: string) => `lv-cloud-copy-prompt-dismissed-${userId}`
const PRE_ACK_TTL_MS = 7 * 24 * 60 * 60_000

/** Remember that the user accepted the notice before opening checkout. */
export function rememberPreCheckoutConsent(userId: string): Promise<void> {
  return chrome.storage.local.set({ [preCheckoutConsentKey(userId)]: { v: SYNC_NOTICE_VERSION, at: Date.now() } })
}

export async function enableSync(): Promise<void> {
  const resp = await sendMessage({ type: 'ENABLE_SYNC' })
  if (resp.type === 'ERROR') throw new Error(resp.message)
}

export async function deleteCloudCopy(): Promise<void> {
  const resp = await sendMessage({ type: 'DELETE_CLOUD_COPY' })
  if (resp.type === 'ERROR') throw new Error(resp.message)
}

export function SyncConsentDialogs({ userId, access, onChanged }: {
  userId: string
  access: SyncAccess | null
  /** Local data may have changed (sync ran / server copy downloaded). */
  onChanged: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // "Not now" lasts for this browser session; Settings can still turn sync on.
  const [consentDismissed, setConsentDismissed] = useState<boolean | null>(null)
  const [cloudDismissed, setCloudDismissed] = useState<boolean | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const autoTried = useRef(false)
  // Hold the dialog until the pre-checkout check is done, so it doesn't flash.
  const [preAckChecked, setPreAckChecked] = useState(false)

  const needsConsent = !!access && access.entitled && !access.consented
  const orphanedCloudCopy = !!access && !access.entitled && access.hasCloudData

  useEffect(() => {
    chrome.storage.session?.get(consentDismissedKey(userId))
      .then((r) => setConsentDismissed(!!r[consentDismissedKey(userId)]))
      .catch(() => setConsentDismissed(false))
    chrome.storage.local.get(cloudPromptDismissedKey(userId))
      .then((r) => setCloudDismissed(!!r[cloudPromptDismissedKey(userId)]))
      .catch(() => setCloudDismissed(false))
  }, [userId])

  // Consent given right before checkout in this browser: apply it.
  useEffect(() => {
    if (!needsConsent || autoTried.current) return
    autoTried.current = true
    chrome.storage.local.get(preCheckoutConsentKey(userId)).then(async (r) => {
      const ack = r[preCheckoutConsentKey(userId)] as { v?: number; at?: number } | undefined
      if (ack && ack.v === SYNC_NOTICE_VERSION && Date.now() - (ack.at ?? 0) < PRE_ACK_TTL_MS) {
        try { await enableSync(); onChanged() } catch { /* fall back to asking */ }
      }
    }).catch(() => {}).finally(() => setPreAckChecked(true))
  }, [needsConsent, userId, onChanged])

  const accept = async () => {
    setBusy(true)
    setError(null)
    try {
      await enableSync()
      onChanged()
    } catch {
      setError('Couldn’t turn on sync. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const notNow = () => {
    setConsentDismissed(true)
    chrome.storage.session?.set({ [consentDismissedKey(userId)]: true }).catch(() => {})
  }

  const keepCloud = () => {
    setCloudDismissed(true)
    setConfirmDelete(false)
    chrome.storage.local.set({ [cloudPromptDismissedKey(userId)]: true }).catch(() => {})
  }

  const doDelete = async () => {
    setBusy(true)
    setError(null)
    try {
      await deleteCloudCopy()
      onChanged()
      keepCloud()
    } catch {
      setError('Couldn’t delete the server copy. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (needsConsent && preAckChecked && consentDismissed === false) {
    return (
      <Dialog
        open
        onClose={notNow}
        title="Turn on sync?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={notNow} disabled={busy}>Not now</Button>
            <Button onClick={accept} loading={busy} data-autofocus>Store on servers and sync</Button>
          </>
        }
      >
        <p className="text-sm text-ink">{SYNC_NOTICE}</p>
        <p className="text-xs text-ink-3 mt-2">{CONSENT_DETAIL}</p>
        {error && <p className="text-xs text-danger mt-2">{error}</p>}
      </Dialog>
    )
  }

  if (!needsConsent && orphanedCloudCopy && cloudDismissed === false) {
    return (
      <Dialog
        open
        onClose={keepCloud}
        title={confirmDelete ? 'Delete server copy?' : 'Sync is off'}
        size="sm"
        footer={
          confirmDelete ? (
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={busy}>Cancel</Button>
              <Button variant="danger" onClick={doDelete} loading={busy}>Delete server copy</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={keepCloud}>Keep for now</Button>
              <Button variant="danger" onClick={() => setConfirmDelete(true)} data-autofocus>Delete server copy</Button>
            </>
          )
        }
      >
        <p className="text-sm text-ink">
          {confirmDelete
            ? 'This removes your links, collections and device list from our servers. Links in this browser are kept.'
            : 'Your links stay in this browser. A copy from when sync was on is still stored on our servers. You can delete it now: anything newer on the server is downloaded here first.'}
        </p>
        {error && <p className="text-xs text-danger mt-2">{error}</p>}
      </Dialog>
    )
  }

  return null
}
