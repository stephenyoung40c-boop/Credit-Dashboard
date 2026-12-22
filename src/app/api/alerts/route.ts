import { centralToday } from '@/lib/central-today'
import { NextRequest, NextResponse } from 'next/server'
import webpush from 'web-push'
import { db } from '@/lib/supabase'
import { expiringCredits, alertText } from '@/lib/alerts'

export const dynamic = 'force-dynamic'

// Daily Vercel cron. Vercel sends "Authorization: Bearer $CRON_SECRET".
// Fails closed if the secret or VAPID keys aren't set.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv) return NextResponse.json({ ok: false, error: 'Alerts not set up' }, { status: 503 })
  webpush.setVapidDetails('https://credit-dashboard-v4.vercel.app', pub, priv)

  const items = await expiringCredits(centralToday())
  if (items.length === 0) return NextResponse.json({ ok: true, sent: 0 })

  const { data: subs, error } = await (db as any).from('push_subscriptions').select('*')
  if (error) return NextResponse.json({ ok: false }, { status: 500 })

  let sent = 0
  for (const s of subs ?? []) {
    const msg = alertText(items, s.owner)
    if (!msg) continue
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ ...msg, url: '/dashboard#today' }),
      )
      sent++
    } catch (e: any) {
      // Phone unsubscribed or app removed: drop it.
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await (db as any).from('push_subscriptions').delete().eq('endpoint', s.endpoint)
      }
    }
  }
  return NextResponse.json({ ok: true, sent })
}
