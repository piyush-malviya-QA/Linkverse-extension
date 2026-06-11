import React, { useState, useEffect, useCallback } from 'react'
import QRCode from 'qrcode'
import type { SWMessage, SyncStatusResponse, PairingInfoResponse, ErrorResponse } from '../../shared/messages'

interface PairingPanelProps {
  onClose: () => void
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '8px', background: '#141821', border: '1px solid #2a3142',
  borderRadius: '6px', color: '#e6e9ef', fontSize: '12px', marginBottom: '8px', boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = { display: 'block', marginBottom: '4px', color: '#8a93a6' }

function QrView() {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    setError('')
    setQrDataUrl(null)
    chrome.runtime.sendMessage(
      { type: 'GET_PAIRING_INFO' } satisfies SWMessage,
      (res: PairingInfoResponse | ErrorResponse) => {
        if (!res || res.type !== 'PAIRING_INFO') {
          setError(res && res.type === 'ERROR' ? res.message : 'Failed to load pairing info')
          return
        }
        QRCode.toDataURL(res.qrPayload, {
          width: 220,
          margin: 1,
          color: { dark: '#e6e9efff', light: '#141821ff' },
        })
          .then(setQrDataUrl)
          .catch(err => setError(String(err)))
      }
    )
  }, [])

  useEffect(() => { load() }, [load])

  if (error) {
    return (
      <div style={{ textAlign: 'center' }}>
        <p style={{ color: '#ff7a7a', marginBottom: '8px' }}>{error}</p>
        <button
          onClick={load}
          style={{ padding: '8px 16px', background: '#7cc4ff', color: '#0b0d12', border: 'none', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}
        >
          Retry
        </button>
      </div>
    )
  }

  if (!qrDataUrl) {
    return <p style={{ color: '#8a93a6', textAlign: 'center' }}>Generating pairing code...</p>
  }

  return (
    <div style={{ textAlign: 'center' }}>
      <img src={qrDataUrl} alt="Pairing QR code" width={220} height={220} style={{ borderRadius: '8px' }} />
      <p style={{ color: '#8a93a6', marginTop: '12px' }}>
        On your phone, open <strong>Settings → Link a Device → Scan Another Device</strong> and scan this code.
      </p>
    </div>
  )
}

export function PairingPanel({ onClose }: PairingPanelProps) {
  const [tab, setTab] = useState<'qr' | 'manual'>('qr')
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
            <span style={{ color: '#6fe39a' }}>✓ Sync is set up</span>
            {status?.lastSyncAt && (
              <div style={{ color: '#8a93a6', marginTop: '4px', fontSize: '11px' }}>
                Last sync: {new Date(status.lastSyncAt).toLocaleTimeString()}
              </div>
            )}
          </div>
          <div style={{ marginBottom: '12px' }}>
            <QrView />
          </div>
          <button
            onClick={handleUnpair}
            style={{ width: '100%', padding: '8px', background: '#3a1f1f', color: '#ff7a7a', border: '1px solid #ff7a7a', borderRadius: '8px', cursor: 'pointer' }}
          >
            Unlink This Device
          </button>
        </div>
      ) : (
        <div>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            {(['qr', 'manual'] as const).map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                style={{
                  flex: 1, padding: '6px', borderRadius: '6px', cursor: 'pointer',
                  background: tab === t ? '#2a3142' : 'none',
                  border: '1px solid #2a3142',
                  color: tab === t ? '#e6e9ef' : '#8a93a6',
                  fontWeight: tab === t ? 600 : 400,
                }}
              >
                {t === 'qr' ? 'Show QR code' : 'Enter secret'}
              </button>
            ))}
          </div>

          {tab === 'qr' ? (
            <QrView />
          ) : (
            <div>
              <p style={{ color: '#8a93a6', marginBottom: '16px' }}>
                Paste the pairing secret from another device to join its library.
              </p>
              <label style={labelStyle}>Pairing Secret (base64)</label>
              <input
                type="text"
                value={secret}
                onChange={e => setSecret(e.target.value)}
                placeholder="Paste secret..."
                style={inputStyle}
              />
              <label style={labelStyle}>Server URL</label>
              <input
                type="text"
                value={wsUrl}
                onChange={e => setWsUrl(e.target.value)}
                style={{ ...inputStyle, marginBottom: '12px' }}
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
      )}
    </div>
  )
}
