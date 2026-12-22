/**
 * GET /api/trip-finder?city=Austin&check_in=2027-01-15&nights=2&charge_date=2026-11-29
 * GET /api/trip-finder?mode=burn&nights=2            (no city: where to burn credits)
 * GET /api/trip-finder?city=all&check_in=...         (every library city for those dates)
 *
 * 1. Credits: hotel_credit_snapshot(charge_date), read live, minus amounts
 *    already planned on Trip Finder trips. Hotel credits count by charge date
 *    (prepaid = the day you book), so charge_date defaults to today.
 * 2. Certs: open Hilton / IHG / Marriott free night certs (same rule as the Certs tab).
 * 3. Hotels: hotel_library rows in that city (every city in burn mode).
 * 4. Prices: rate_cache rows for those dates, plus check-in ±3 days for flex.
 * 5. Rank: net cost after credits and perks (see lib/trip-finder).
 */
import { centralToday } from '@/lib/central-today'
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth'
import { db } from '@/lib/supabase'
import { rankOptions, addDays, isoDay, type SnapshotRow, type LibHotel, type RateRow, type CertRow, type FlexDate } from '@/lib/trip-finder'

export const dynamic = 'force-dynamic'
const DAY = /^\d{4}-\d{2}-\d{2}$/
const BRAND: Array<[RegExp, CertRow['brand']]> = [[/hilton/i, 'hilton'], [/ihg/i, 'ihg'], [/marriott/i, 'marriott']]
const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000)

export async function GET(req: NextRequest) {
  if (!await isAuthenticated(req)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const sp = new URL(req.url).searchParams
  const burn = sp.get('mode') === 'burn'
  const city = (sp.get('city') ?? '').trim()
  const allCities = !burn && (!city || city.toLowerCase() === 'all' || city.toLowerCase() === 'all cities')
  const nights = Math.max(1, Math.min(30, parseInt(sp.get('nights') ?? '1', 10) || 1))
  const todayIso = isoDay(centralToday())
  const chargeDate = sp.get('charge_date') || todayIso
  const checkIn = sp.get('check_in') || (burn ? chargeDate : '')
  if (!DAY.test(chargeDate) || !DAY.test(checkIn)) {
    return NextResponse.json({ ok: false, error: 'Need check_in (YYYY-MM-DD) and nights' }, { status: 400 })
  }
  const checkOut = addDays(checkIn, nights)

  let libQ = db.from('hotel_library').select('*').eq('active', true)
  if (!burn && !allCities) libQ = libQ.ilike('city', city)

  // Keep saved/booked trips in step with Monarch statement credits before reading holds.
  await db.rpc('reconcile_trip_allocations').then(() => null, () => null)

  const [snap, lib, rates, creditIds, allocs, certs, reds, saved] = await Promise.all([
    // @ts-expect-error rpc isn't in the typed Database schema
    db.rpc('hotel_credit_snapshot', { as_of: chargeDate }),
    libQ,
    burn
      ? Promise.resolve({ data: [] as RateRow[] })
      : db.from('rate_cache').select('*').gte('check_in', addDays(checkIn, -3)).lte('check_in', addDays(checkIn, 3)),
    db.from('credits').select('id, name, cards(owner, display_name)').eq('active', true),
    // Holds: saved (planned) and booked-but-not-posted (committed). Posted ones are already in usage_log.
    db.from('trip_allocations').select('credit_id, certificate_id, amount_cents, period_key, trips!inner(status)')
      .in('status', ['planned', 'committed']).in('trips.status', ['planning', 'researching', 'booked']),
    db.from('certificates').select('id, name, anniversary_month, anniversary_day, cards(owner, display_name)')
      .eq('cert_type', 'recurring').neq('status', 'expired'),
    db.from('cert_redemptions').select('certificate_id, year'),
    db.from('trips').select('id, title, destination, check_in, check_out, nights, status, target_cost_cents, notes, trip_allocations(amount_cents, status)')
      .in('status', ['planning', 'booked']).like('notes', 'Trip Finder%').order('check_in'),
  ])
  if (snap.error) return NextResponse.json({ ok: false, error: snap.error.message }, { status: 500 })
  if (lib.error) return NextResponse.json({ ok: false, error: lib.error.message }, { status: 500 })

  // Credit ids for each snapshot row (owner + card + credit name), then subtract planned amounts.
  type Joined = { id: string; name: string; cards: { owner: string; display_name: string } | null }
  const idByKey = new Map<string, string>()
  for (const c of (creditIds.data ?? []) as unknown as Joined[]) {
    if (c.cards) idByKey.set(`${c.cards.owner}|${c.cards.display_name}|${c.name}`, c.id)
  }
  const planned = new Map<string, number>()
  const plannedCerts = new Set<string>()
  for (const a of (allocs.data ?? []) as Array<{ credit_id: string | null; certificate_id: string | null; amount_cents: number; period_key: string | null }>) {
    if (a.credit_id) { const k = `${a.credit_id}|${a.period_key ?? ''}`; planned.set(k, (planned.get(k) ?? 0) + a.amount_cents) }
    if (a.certificate_id) plannedCerts.add(`${a.certificate_id}|${a.period_key ?? ''}`)
  }
  const credits = ((snap.data ?? []) as SnapshotRow[]).map(c => {
    const credit_id = idByKey.get(`${c.owner}|${c.card}|${c.credit}`) ?? null
    const p = credit_id ? (planned.get(`${credit_id}|${c.period_key}`) ?? 0) + (planned.get(`${credit_id}|`) ?? 0) : 0
    return { ...c, credit_id, planned_cents: p, remaining_cents: Math.max(0, c.remaining_cents - p) }
  }).filter(c => c.remaining_cents > 0)

  // Open free night certs: current cert year not redeemed (same rule as the Certs tab).
  const today = new Date(chargeDate + 'T12:00:00')
  const redeemed = new Set(((reds.data ?? []) as Array<{ certificate_id: string; year: number }>).map(r => `${r.certificate_id}|${r.year}`))
  type CertJoined = { id: string; name: string; anniversary_month: number | null; anniversary_day: number | null; cards: { owner: string; display_name: string } | null }
  const certRows: CertRow[] = []
  for (const c of (certs.data ?? []) as unknown as CertJoined[]) {
    const brand = BRAND.find(([re]) => re.test(c.name))?.[1]
    if (!brand || !c.anniversary_month || !c.anniversary_day || !c.cards) continue
    const thisYear = new Date(today.getFullYear(), c.anniversary_month - 1, c.anniversary_day, 12)
    const issueYear = thisYear <= today ? today.getFullYear() : today.getFullYear() - 1
    if (redeemed.has(`${c.id}|${issueYear}`) || plannedCerts.has(`${c.id}|${issueYear}`) || plannedCerts.has(`${c.id}|`)) continue
    const expires = isoDay(new Date(issueYear + 1, c.anniversary_month - 1, c.anniversary_day, 12))
    certRows.push({ id: c.id, name: c.name, owner: c.cards.owner, card: c.cards.display_name, brand, expires, days_left: daysBetween(chargeDate, expires), issue_year: issueYear })
  }

  const hotels = (lib.data ?? []) as unknown as LibHotel[]
  const allRates = (rates.data ?? []) as unknown as RateRow[]
  const exact = allRates.filter(r => r.check_in === checkIn && daysBetween(r.check_in, r.check_out) === nights)
  const results = rankOptions(credits, hotels, exact, nights, certRows, checkIn)

  // Flex: other check-in dates within ±3 days that are already priced.
  if (!burn) {
    const altDays = Array.from(new Set(allRates
      .filter(r => r.check_in !== checkIn && daysBetween(r.check_in, r.check_out) === nights)
      .map(r => r.check_in))).sort()
    for (const d of altDays) {
      const alt = rankOptions(credits, hotels, allRates.filter(r => r.check_in === d && daysBetween(r.check_in, r.check_out) === nights), nights, certRows, d)
      for (const a of alt) {
        const main = results.find(r => r.hotel.id === a.hotel.id)
        if (!main || !a.best || !a.best.rateFresh) continue
        if (main.best && a.best.netCents >= main.best.netCents) continue
        const f: FlexDate = { checkIn: d, netCents: a.best.netCents, outOfPocketCents: a.best.outOfPocketCents, program: a.best.program }
        main.flex = [...(main.flex ?? []), f]
      }
    }
  }

  // Empty state help: which cities the library does cover.
  let libraryCities: string[] = []
  if (hotels.length === 0 || burn || allCities) {
    const { data } = await db.from('hotel_library').select('city').eq('active', true)
    libraryCities = Array.from(new Set((data ?? []).map((r: { city: string }) => r.city))).sort()
  }

  // Burn mode: best hotel per city, most expiring credit burned first.
  const burnList = burn
    ? libraryCities.map(c => results.filter(r => r.hotel.city === c && r.best)
        .sort((a, b) => b.best!.burnsExpiringCents - a.best!.burnsExpiringCents || a.best!.netCents - b.best!.netCents)[0])
        .filter(Boolean)
        .sort((a, b) => b!.best!.burnsExpiringCents - a!.best!.burnsExpiringCents || a!.best!.netCents - b!.best!.netCents)
    : []

  return NextResponse.json({
    ok: true,
    mode: burn ? 'burn' : 'trip',
    libraryCities,
    trip: { city: burn ? '' : allCities ? 'All cities' : city, checkIn, checkOut, nights, chargeDate },
    credits: credits.sort((a, b) => a.priority - b.priority || a.period_end.localeCompare(b.period_end)),
    certs: certRows,
    results: burn ? burnList : results,
    saved: saved.data ?? [],
  })
}
