import { NextRequest, NextResponse } from 'next/server'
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
  return NextResponse.json({ ok: !error }, { status: error ? 500 : 200 })
}

export async function DELETE(req: NextRequest) {
  const { endpoint } = await req.json().catch(() => ({}))
  if (typeof endpoint !== 'string') return NextResponse.json({ ok: false }, { status: 400 })
  const { error } = await (db as any).from('push_subscriptions').delete().eq('endpoint', endpoint)
  return NextResponse.json({ ok: !error }, { status: error ? 500 : 200 })
}
