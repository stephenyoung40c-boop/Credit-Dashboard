import { NextRequest, NextResponse } from 'next/server'
import webpush from 'web-push'
import { db } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

// Signed-in only (middleware). Saves or removes this phone's alert subscription.
export async function POST(req: NextRequest) {
  const { subscription, owner } = await req.json().catch(() => ({}))
  const endpoint = subscription?.endpoint
  const p256dh = subscription?.keys?.p256dh
  const auth = subscription?.keys?.auth
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || !p256dh || !auth) {
    return NextResponse.json({ ok: false, error: 'Bad subscription' }, { status: 400 })
  }
  const who = owner === 'stephen' || owner === 'katie' ? owner : 'all'
  const { error } = await (db as any).from('push_subscriptions')
    .upsert({ endpoint, p256dh, auth, owner: who }, { onConflict: 'endpoint' })
  if (error) return NextResponse.json({ ok: false }, { status: 500 })

  // Confirmation alert, so you know this phone can receive them.
  let tested = false
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY
  if (pub && priv) {
    try {
      webpush.setVapidDetails('https://credit-dashboard-v4.vercel.app', pub, priv)
      await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify({
        title: 'Alerts are on',
        body: "You'll get a note here 7 days before a credit resets.",
        url: '/dashboard#today',
      }))
      tested = true
    } catch {}
  }
  return NextResponse.json({ ok: true, tested })
}

export async function DELETE(req: NextRequest) {
  const { endpoint } = await req.json().catch(() => ({}))
  if (typeof endpoint !== 'string') return NextResponse.json({ ok: false }, { status: 400 })
  const { error } = await (db as any).from('push_subscriptions').delete().eq('endpoint', endpoint)
  return NextResponse.json({ ok: !error }, { status: error ? 500 : 200 })
}
