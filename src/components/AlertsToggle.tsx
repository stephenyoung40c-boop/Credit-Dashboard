'use client'

/**
 * One row: turn phone alerts on or off for this device.
 * Hidden until alerts are set up (VAPID key present) and the browser supports push.
 */
import { useEffect, useState } from 'react'

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY

function keyBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

type State = 'loading' | 'off' | 'on' | 'install' | 'blocked' | 'hidden'

export default function AlertsToggle({ who }: { who: 'all' | 'stephen' | 'katie' }) {
  const [state, setState] = useState<State>('loading')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!KEY || !('serviceWorker' in navigator)) { setState('hidden'); return }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone
    if (!('PushManager' in window)) { setState(ios && !standalone ? 'install' : 'hidden'); return }
    if (Notification.permission === 'denied') { setState('blocked'); return }
    navigator.serviceWorker.ready
      .then(r => r.pushManager.getSubscription())
      .then(s => setState(s ? 'on' : 'off'))
      .catch(() => setState('hidden'))
  }, [])

  const turnOn = async () => {
    setBusy(true)
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') { setState(perm === 'denied' ? 'blocked' : 'off'); return }
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY!) })
      const res = await fetch('/api/push/subscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub.toJSON(), owner: who }),
      })
      setState(res.ok ? 'on' : 'off')
    } catch { setState('off') } finally { setBusy(false) }
  }

  const turnOff = async () => {
    setBusy(true)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        })
        await sub.unsubscribe()
      }
      setState('off')
    } finally { setBusy(false) }
  }

  if (state === 'hidden' || state === 'loading') return null

  const text = {
    off: 'Get a phone alert 7 days before a credit resets.',
    on: 'Alerts are on for this phone.',
    install: 'To get alerts on iPhone, add this to your Home Screen first (Share, then Add to Home Screen).',
    blocked: 'Notifications are blocked for this site in your phone settings.',
  }[state]

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 24, padding: '14px 16px',
      background: '#fff', border: '1px solid var(--sand)', borderRadius: 14 }}>
      <span style={{ fontSize: 18 }}>🔔</span>
      <p style={{ flex: 1, fontSize: 13, color: 'var(--bark)', lineHeight: 1.4 }}>{text}</p>
      {(state === 'off' || state === 'on') && (
        <button onClick={state === 'off' ? turnOn : turnOff} disabled={busy} style={{
          padding: '8px 14px', borderRadius: 999, fontSize: 13, cursor: 'pointer', flexShrink: 0,
          border: '1px solid var(--ink)', background: state === 'off' ? 'var(--ink)' : '#fff',
          color: state === 'off' ? '#fff' : 'var(--ink)',
        }}>
          {busy ? '…' : state === 'off' ? 'Turn on' : 'Turn off'}
        </button>
      )}
    </div>
  )
}
