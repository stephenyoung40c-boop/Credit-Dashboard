/**
 * POST /api/trip-finder/rate — save one price to rate_cache.
 * Body: { hotel_name, hotel_library_id?, check_in, check_out, program,
 *         nightly_usd, source?, confidence?, booking_url? }
 * program: cash | fhr | thc | edit | citi_travel | csp_hotel
 */
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth'
import { db } from '@/lib/supabase'

const PROGRAMS = ['cash', 'fhr', 'thc', 'edit', 'citi_travel', 'csp_hotel']

export async function POST(req: NextRequest) {
  if (!await isAuthenticated(req)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const b = await req.json()
  const nightly = Number(b.nightly_usd)
  if (!b.hotel_name || !b.check_in || !b.check_out || !PROGRAMS.includes(b.program) || !(nightly > 0)) {
    return NextResponse.json({ ok: false, error: 'Need hotel_name, check_in, check_out, program and nightly_usd' }, { status: 400 })
  }
  const url = typeof b.booking_url === 'string' && /^https:\/\//.test(b.booking_url) ? b.booking_url : null
  const cents = Math.round(nightly * 100)
  const { error } = await db.from('rate_cache').upsert({
    hotel_name: b.hotel_name,
    hotel_library_id: b.hotel_library_id ?? null,
    check_in: b.check_in,
    check_out: b.check_out,
    program: b.program,
    rate_low_cents: cents,
    rate_high_cents: cents,
    rate_source: b.source ?? 'Entered by hand',
    rate_confidence: ['HIGH', 'MEDIUM', 'LOW'].includes(b.confidence) ? b.confidence : 'HIGH',
    booking_url: url,
    researched_at: new Date().toISOString(),
  } as never, { onConflict: 'hotel_name,check_in,check_out,program' })
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
