/**
 * POST   /api/trip-finder/save          save a Trip Finder option as a planned trip
 * PATCH  /api/trip-finder/save?id=...   mark it booked
 * DELETE /api/trip-finder/save?id=...   remove a saved (not yet booked) trip, freeing its credits
 *
 * Allocations: planned (saved) -> committed (booked) -> posted (the monthly Monarch sync
 * matched the statement credit; see reconcile_trip_allocations in migration 017).
 * Trip Finder holds back planned + committed only, so a credit is never counted twice.
 * Nothing here books or pays for anything.
 */
import { centralToday } from '@/lib/central-today'
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth'
import { db } from '@/lib/supabase'

type B = {
  nights: number; card: string; owner: string; creditId: string | null; certId: string | null
  creditCents: number; selectCents: number; periodKey?: string | null
  selectCreditId?: string | null; selectPeriodKey?: string | null
}
type In = {
  city: string; check_in: string; check_out: string; nights: number; charge_date: string
  hotel: string; hotel_library_id: string | null; program: string
  out_of_pocket_cents: number; bookings: B[]
}

const unauthorized = () => NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })

export async function POST(req: NextRequest) {
  if (!await isAuthenticated(req)) return unauthorized()
  const b = await req.json() as In
  if (!b.hotel || !b.city || !b.check_in || !b.check_out || !Array.isArray(b.bookings)) {
    return NextResponse.json({ ok: false, error: 'Missing trip details' }, { status: 400 })
  }
  const { data: trip, error } = await db.from('trips').insert({
    title: b.hotel,
    destination: b.city,
    check_in: b.check_in,
    check_out: b.check_out,
    nights: b.nights,
    status: 'planning',
    target_cost_cents: b.out_of_pocket_cents,
    notes: `Trip Finder · ${b.program} · book by ${b.charge_date} · ` +
      b.bookings.map(x => `${x.nights}n on ${x.owner} ${x.card}`).join('; '),
  } as never).select('id').single()
  if (error || !trip) return NextResponse.json({ ok: false, error: error?.message ?? 'Save failed' }, { status: 500 })
  const tripId = (trip as { id: string }).id

  await db.from('trip_shortlist').insert({ trip_id: tripId, hotel_name: b.hotel, hotel_library_id: b.hotel_library_id, rank: 1 } as never)
  const rows: Array<Record<string, unknown>> = []
  for (const x of b.bookings) {
    const base = { trip_id: tripId, status: 'planned', book_by: b.charge_date, notes: `${x.owner} ${x.card}` }
    if (x.certId) rows.push({ ...base, certificate_id: x.certId, amount_cents: x.creditCents, period_key: x.periodKey ?? null })
    else if (x.creditId) rows.push({ ...base, credit_id: x.creditId, amount_cents: x.creditCents, period_key: x.periodKey ?? null })
    if (x.selectCreditId && x.selectCents > 0) {
      rows.push({ ...base, credit_id: x.selectCreditId, amount_cents: x.selectCents, period_key: x.selectPeriodKey ?? null, notes: `${x.owner} ${x.card} Select` })
    }
  }
  if (rows.length) {
    const { error: aErr } = await db.from('trip_allocations').insert(rows as never)
    if (aErr) return NextResponse.json({ ok: false, error: aErr.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true, trip_id: tripId, allocations: rows.length })
}

/** Booked: credits move to committed and wait for Monarch; a cert is logged as redeemed now. */
export async function PATCH(req: NextRequest) {
  if (!await isAuthenticated(req)) return unauthorized()
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return NextResponse.json({ ok: false, error: 'Missing id' }, { status: 400 })
  const now = new Date().toISOString()
  const { data: rows, error } = await db.from('trip_allocations').select('id, certificate_id, period_key')
    .eq('trip_id', id).eq('status', 'planned')
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  for (const r of (rows ?? []) as Array<{ certificate_id: string | null; period_key: string | null }>) {
    if (r.certificate_id) {
      const year = parseInt(r.period_key ?? '', 10) || centralToday().getFullYear()
      await db.from('cert_redemptions').upsert({ certificate_id: r.certificate_id, year, redeemed_at: now } as never,
        { onConflict: 'certificate_id,year' })
    }
  }
  await db.from('trip_allocations').update({ status: 'committed', booked_at: now } as never).eq('trip_id', id).eq('status', 'planned')
  const { error: tErr } = await db.from('trips').update({ status: 'booked' } as never).eq('id', id).like('notes', 'Trip Finder%')
  if (tErr) return NextResponse.json({ ok: false, error: tErr.message }, { status: 500 })
  await db.rpc('reconcile_trip_allocations').then(() => null, () => null)
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  if (!await isAuthenticated(req)) return unauthorized()
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return NextResponse.json({ ok: false, error: 'Missing id' }, { status: 400 })
  const { data: t } = await db.from('trips').select('status').eq('id', id).like('notes', 'Trip Finder%').single()
  if (!t || (t as { status: string }).status !== 'planning') {
    return NextResponse.json({ ok: false, error: 'Only saved, unbooked Trip Finder trips can be removed here' }, { status: 400 })
  }
  await db.from('trip_allocations').update({ status: 'cancelled' } as never).eq('trip_id', id).eq('status', 'planned')
  const { error } = await db.from('trips').update({ status: 'cancelled' } as never).eq('id', id)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
