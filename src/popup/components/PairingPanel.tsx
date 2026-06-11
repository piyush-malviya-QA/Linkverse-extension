import React, { useState, useEffect } from 'react'
import type { SWMessage, SyncStatusResponse } from '../../shared/messages'

interface PairingPanelProps {
  onClose: () => void
}

export function PairingPanel({ onClose }: PairingPanelProps) {
  const [secret, setSecret] = useState('')
  const [wsUrl, setWsUrl] = useState('wss://sync.linkverse.dev')
  const [status, setStatus] = useState<SyncStatusResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    chrome.runtime.sendMessage({ type: 'GET_SYNC_STATUS' } satisfies SWMessage, (res: SyncStatusResponse) => {
      setStatus(res)
    })
  }, [])

  const handlePair = async () => {
    if (!secret.trim()) { setError('Enter the secret from the mobile app QR code'); return }
    setLoading(true)
    setError('')
    chrome.runtime.sendMessage(
      { type: 'PAIR_DEVICE', secret: secret.trim(), wsUrl } satisfies SWMessage,
      (res) => {
        setLoading(false)
        if (res.success) {
          setStatus(prev => prev ? { ...prev, paired: true, status: 'syncing' } : null)
          onClose()
        } else {
          setError(res.error ?? 'Pairing failed')
        }
      }
    )
  }

  const handleUnpair = () => {
    chrome.runtime.sendMessage({ type: 'UNPAIR_DEVICE' } satisfies SWMessage, () => {
      setStatus(prev => prev ? { ...prev, paired: false, status: 'not_configured' } : null)
    })
  }

  const isPaired = status?.paired

  return (
    <div style={{ padding: '16px', fontSize: '13px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <span style={{ fontWeight: 600, fontSize: '15px' }}>Link a Device</span>
        <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: '#8a93a6' }}>×</button>
      </div>

      {isPaired ? (
        <div>
          <div style={{ padding: '12px', background: '#1f3a2a', borderRadius: '8px', marginBottom: '12px' }}>
            <span style={{ color: '#6fe39a' }}>✓ Syncing with mobile app</span>
            {status?.lastSyncAt && (
              <div style={{ color: '#8a93a6', marginTop: '4px', fontSize: '11px' }}>
                Last sync: {new Date(status.lastSyncAt).toLocaleTimeString()}
              </div>
            )}
          </div>
          <button
            onClick={handleUnpair}
            style={{ width: '100%', padding: '8px', background: '#3a1f1f', color: '#ff7a7a', border: '1px solid #ff7a7a', borderRadius: '8px', cursor: 'pointer' }}
          >
            Unlink Device
          </button>
        </div>
      ) : (
        <div>
          <p style={{ color: '#8a93a6', marginBottom: '16px' }}>
            Open <strong>Settings → Link a Device</strong> in the Linkverse mobile app, then enter the pairing secret shown in the QR code.
          </p>
          <label style={{ display: 'block', marginBottom: '4px', color: '#8a93a6' }}>Pairing Secret (base64)</label>
          <input
            type="text"
            value={secret}
            onChange={e => setSecret(e.target.value)}
            placeholder="Paste secret from QR code..."
            style={{ width: '100%', padding: '8px', background: '#141821', border: '1px solid #2a3142', borderRadius: '6px', color: '#e6e9ef', fontSize: '12px', marginBottom: '8px', boxSizing: 'border-box' }}
          />
          <label style={{ display: 'block', marginBottom: '4px', color: '#8a93a6' }}>Server URL</label>
          <input
            type="text"
            value={wsUrl}
            onChange={e => setWsUrl(e.target.value)}
            style={{ width: '100%', padding: '8px', background: '#141821', border: '1px solid #2a3142', borderRadius: '6px', color: '#e6e9ef', fontSize: '12px', marginBottom: '12px', boxSizing: 'border-box' }}
          />
          {error && <p style={{ color: '#ff7a7a', marginBottom: '8px' }}>{error}</p>}
          <button
            onClick={handlePair}
            disabled={loading}
            style={{ width: '100%', padding: '10px', background: '#7cc4ff', color: '#0b0d12', border: 'none', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}
          >
            {loading ? 'Linking...' : 'Link Device'}
          </button>
        </div>
      )}
    </div>
  )
}
