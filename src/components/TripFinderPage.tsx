'use client'

/**
 * TripFinderPage — "2 nights in Austin, Jan 15" in, ranked hotels out.
 *
 * Reads open hotel credits live (hotel_credit_snapshot), filters the hotel
 * library to that city, prices from rate_cache, and ranks by net cost after
 * credits and perks. Prices with no cache entry fall back to the library's
 * old estimate and are flagged. Add a price by hand per hotel (from MaxFHR,
 * EditMaxxer or the portal), or copy the pricing request for Claude, which
 * fills rate_cache with SlickTrip cash rates.
 */

import { useState } from 'react'
import { parseAsk, isoDay, PROGRAM_LABEL, EXPIRING_DAYS, type Option, type HotelResult, type SnapshotRow, type CertRow, type Program } from '@/lib/trip-finder'

const money = (c: number) => (c < 0 ? '-' : '') + '$' + Math.abs(Math.round(c / 100)).toLocaleString()
const ownerName = (o: string) => (o === 'katie' ? 'Katie' : 'Stephen')
const box: React.CSSProperties = { background: '#fff', border: '1px solid var(--sand)', borderRadius: 12, padding: 16, marginBottom: 16 }
const input: React.CSSProperties = { padding: '8px 10px', borderRadius: 8, border: '1px solid var(--sand)', fontSize: 14, background: '#fff' }
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: 'none', background: 'var(--ox)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }
const ghost: React.CSSProperties = { ...btn, background: '#fff', color: 'var(--ox)', border: '1px solid var(--ox)' }
const small: React.CSSProperties = { fontSize: 12, color: 'var(--bark)' }
const link: React.CSSProperties = { color: 'var(--ox)', fontWeight: 600, fontSize: 13 }

type Saved = { id: string; status: string; title: string; destination: string; check_in: string; check_out: string; nights: number; target_cost_cents: number | null; notes: string; trip_allocations: Array<{ amount_cents: number; status: string }> }
type Resp = {
  ok: boolean; error?: string; mode: 'trip' | 'burn'
  certs: CertRow[]; saved: Saved[]
  trip: { city: string; checkIn: string; checkOut: string; nights: number; chargeDate: string }
  credits: SnapshotRow[]
  results: HotelResult[]
  libraryCities: string[]
}

const RATE_PROGRAMS: Array<{ v: string; l: string }> = [
  { v: 'cash', l: 'Cash (any site)' }, { v: 'fhr', l: 'Amex FHR' }, { v: 'thc', l: 'Amex THC' },
  { v: 'edit', l: 'Chase Edit' }, { v: 'citi_travel', l: 'Citi Travel' }, { v: 'csp_hotel', l: 'Chase Travel' },
]

export default function TripFinderPage({ today }: { today: string }) {
  const todayIso = isoDay(new Date(today))
  const [ask, setAsk] = useState('')
  const [city, setCity] = useState('')
  const [checkIn, setCheckIn] = useState(() => {
    const d = new Date(today); d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7 || 7)); return isoDay(d)   // next Friday
  })
  const [nights, setNights] = useState(2)
  const [chargeDate, setChargeDate] = useState(todayIso)
  const [data, setData] = useState<Resp | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [rankBy, setRankBy] = useState<'net' | 'oop' | 'exp'>('net')

  async function run(c = city, ci = checkIn, n = nights, cd = chargeDate) {
    if (!ci) { setErr('Add a check-in date.'); return }
    if (!c.trim()) c = 'All cities'
    setErr(''); setLoading(true)
    try {
      setCity(c)
      const q = new URLSearchParams({ city: c, check_in: ci, nights: String(n), charge_date: cd })
      const r = await fetch('/api/trip-finder?' + q.toString())
      const j = await r.json() as Resp
      if (!j.ok) throw new Error(j.error || 'Search failed')
      setData(j)
    } catch (e) { setErr((e as Error).message) } finally { setLoading(false) }
  }

  async function runBurn(n = nights, cd = chargeDate) {
    setErr(''); setLoading(true)
    try {
      const r = await fetch('/api/trip-finder?' + new URLSearchParams({ mode: 'burn', nights: String(n), charge_date: cd }).toString())
      const j = await r.json() as Resp
      if (!j.ok) throw new Error(j.error || 'Search failed')
      setData(j)
    } catch (e) { setErr((e as Error).message) } finally { setLoading(false) }
  }
  const rerun = () => data?.mode === 'burn' ? runBurn() : run(data?.trip.city, data?.trip.checkIn, data?.trip.nights, data?.trip.chargeDate)

  async function savedAction(id: string, method: 'DELETE' | 'PATCH') {
    await fetch('/api/trip-finder/save?id=' + id, { method })
    rerun()
  }

  function submitAsk(e: React.FormEvent) {
    e.preventDefault()
    const p = parseAsk(ask, new Date(today))
    if (!p) { setErr('Try "2 nights in Austin, Jan 15".'); return }
    setCity(p.city); setCheckIn(p.checkIn); setNights(p.nights)
    run(p.city, p.checkIn, p.nights, chargeDate)
  }

  function copyPricingRequest() {
    if (!data) return
    const names = data.results.map(r => `- ${r.hotel.name}`).join('\n')
    const text = [
      `Price these ${data.trip.city === 'All cities' ? '' : data.trip.city + ' '}hotels for ${data.trip.checkIn} to ${data.trip.checkOut} (${data.trip.nights} nights, 2 adults) with SlickTrip, free tier only. If quick, also check-in 1 to 3 days either side, same nights.`,
      names,
      `Save each lowest standard-room nightly rate (taxes in if shown) to rate_cache in Supabase project mazzewarqaggymzjbnll: program 'cash', rate_source 'SlickTrip <seller>', rate_confidence HIGH if within 30 days else MEDIUM, booking_url = the SlickTrip link, upsert on (hotel_name, check_in, check_out, program). Use the hotel names exactly as listed. Book nothing.`,
    ].join('\n')
    navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) })
  }

  // Amex lodging resets each half-year; Edit, Select and Citi reset Jan 1. A stay in a later
  // half-year can wait for the reset and book on its first day.
  const half = (iso: string) => parseInt(iso.slice(0, 4), 10) * 2 + (parseInt(iso.slice(5, 7), 10) >= 7 ? 1 : 0)
  const resetDate = checkIn && half(checkIn) > half(todayIso) ? `${checkIn.slice(0, 4)}-${parseInt(checkIn.slice(5, 7), 10) >= 7 ? '07' : '01'}-01` : ''

  const ranked = (data?.results.filter(r => r.best) ?? []).slice().sort((a, b) =>
    rankBy === 'oop'
      ? (a.best!.outOfPocketCents - b.best!.outOfPocketCents) || (a.best!.netCents - b.best!.netCents)
      : rankBy === 'exp'
        ? (b.best!.burnsExpiringCents - a.best!.burnsExpiringCents) || (a.best!.netCents - b.best!.netCents)
        : (a.best!.netCents - b.best!.netCents))
  const unfit = data?.results.filter(r => !r.best) ?? []
  const hotelCredits = data?.credits.filter(c => c.priority < 9) ?? []
  const travelCredits = data?.credits.filter(c => c.priority >= 9) ?? []

  return (
    <div>
      <div style={box}>
        <form onSubmit={submitAsk} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input value={ask} onChange={e => setAsk(e.target.value)} placeholder='2 nights in Austin, Jan 15'
            style={{ ...input, flex: '1 1 240px' }} />
          <button type='submit' style={btn}>{loading ? 'Finding…' : 'Find'}</button>
        </form>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12, alignItems: 'flex-end' }}>
          <label style={small}>City<br /><input value={city} onChange={e => setCity(e.target.value)} placeholder='All cities' style={{ ...input, width: 140 }} /></label>
          <label style={small}>Check-in<br /><input type='date' value={checkIn} onChange={e => setCheckIn(e.target.value)} style={input} /></label>
          <label style={small}>Nights<br /><input type='number' min={1} max={30} value={nights} onChange={e => setNights(Math.max(1, parseInt(e.target.value, 10) || 1))} style={{ ...input, width: 70 }} /></label>
          <label style={small}>Book (charge) date<br /><input type='date' value={chargeDate} onChange={e => setChargeDate(e.target.value || todayIso)} style={input} /></label>
          <button onClick={() => run()} style={ghost}>Update</button>
          <button onClick={() => runBurn()} style={{ ...ghost, fontWeight: 500 }}>Where do my credits burn best?</button>
          {checkIn && chargeDate !== checkIn && (
            <button onClick={() => { setChargeDate(checkIn); run(city, checkIn, nights, checkIn) }} style={{ ...ghost, fontWeight: 500 }}>What if I book on check-in day?</button>
          )}
          {resetDate && chargeDate !== resetDate && (
            <button onClick={() => { setChargeDate(resetDate); run(city, checkIn, nights, resetDate) }} style={{ ...ghost, fontWeight: 500 }}>Wait and book on {resetDate} (credits reset)</button>
          )}
          {chargeDate !== todayIso && (
            <button onClick={() => { setChargeDate(todayIso); run(city, checkIn, nights, todayIso) }} style={{ ...ghost, fontWeight: 500 }}>Book today</button>
          )}
        </div>
        <p style={{ ...small, marginTop: 8 }}>Hotel credits count by charge date. Prepaid stays charge the day you book, so the default is today. Leave City blank to compare every city.</p>
        {err && <p style={{ fontSize: 13, color: '#b91c1c', marginTop: 8 }}>{err}</p>}
      </div>

      {data && (
        <>
          <div style={box}>
            <h3 className='fr' style={{ fontSize: 18 }}>Open credits if you book {data.trip.chargeDate === todayIso ? 'today' : data.trip.chargeDate}</h3>
            {hotelCredits.length === 0 && <p style={{ ...small, marginTop: 6 }}>No open hotel credits on that date.</p>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {hotelCredits.map((c, i) => (
                <span key={i} style={{ fontSize: 12, padding: '4px 8px', borderRadius: 999, background: '#ecfdf5', color: '#065f46' }}>
                  {ownerName(c.owner)} {c.card}: {money(c.remaining_cents)} {shortCredit(c.credit)}{c.min_nights > 1 ? ` · ${c.min_nights}+ nights` : ''}{c.days_left <= EXPIRING_DAYS ? ` · expires in ${c.days_left} days` : ''}
                </span>
              ))}
            </div>
            {data.certs.length > 0 && (
              <p style={{ ...small, marginTop: 8 }}>
                Free night certs: {data.certs.map(c => `${ownerName(c.owner)} ${c.name} (expires ${c.expires}${c.days_left <= EXPIRING_DAYS ? `, ${c.days_left} days` : ''})`).join(' · ')}
              </p>
            )}
            {travelCredits.length > 0 && (
              <p style={{ ...small, marginTop: 8 }}>
                Use last: {travelCredits.map(c => `${ownerName(c.owner)} Reserve travel ${money(c.remaining_cents)}`).join(' · ')}
              </p>
            )}
          </div>

          {data.mode === 'burn' && (
            <div style={box}>
              <h3 className='fr' style={{ fontSize: 18 }}>Where {data.trip.nights} night{data.trip.nights > 1 ? 's' : ''} burn credits best, booked {data.trip.chargeDate === todayIso ? 'today' : data.trip.chargeDate}</h3>
              <p style={{ ...small, marginTop: 4 }}>Best hotel per library city. Credits that expire soonest come first. Prices are estimates until you pick dates.</p>
              {ranked.length === 0 && <p style={{ ...small, marginTop: 8 }}>No open credit fits any library hotel for {data.trip.nights} night{data.trip.nights > 1 ? 's' : ''}. Try more nights.</p>}
              {ranked.map(r => (
                <div key={r.hotel.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--sand)', paddingTop: 8, marginTop: 8, flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                    <button onClick={() => { setCity(r.hotel.city) }} style={{ ...link, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 15 }}>{r.hotel.city}</button>
                    <p style={small}>{r.hotel.name} · {PROGRAM_LABEL[r.best!.program]} · {money(r.best!.creditsCents)} credits used{r.best!.burnsExpiringCents > 0 ? `, ${money(r.best!.burnsExpiringCents)} expiring soon` : ''}</p>
                  </div>
                  <p style={{ fontSize: 16, fontWeight: 700 }}>{money(r.best!.netCents)} <span style={small}>net</span></p>
                </div>
              ))}
              {ranked.length > 0 && <p style={{ ...small, marginTop: 8 }}>Tap a city, pick a check-in date, then Update.</p>}
            </div>
          )}

          {data.mode !== 'burn' && (
          <div style={box}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'baseline' }}>
              <h3 className='fr' style={{ fontSize: 18 }}>
                {data.trip.city}, {data.trip.checkIn} to {data.trip.checkOut} ({data.trip.nights} night{data.trip.nights > 1 ? 's' : ''})
              </h3>
              {data.results.length > 0 && (
                <button onClick={copyPricingRequest} style={ghost}>{copied ? 'Copied' : 'Copy pricing request for Claude'}</button>
              )}
            </div>
            {ranked.length > 1 && (
              <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center' }}>
                <span style={small}>Rank by</span>
                {(['net', 'oop', 'exp'] as const).map(k => (
                  <button key={k} onClick={() => setRankBy(k)}
                    style={{ ...ghost, padding: '4px 10px', fontSize: 12, background: rankBy === k ? 'var(--ox)' : '#fff', color: rankBy === k ? '#fff' : 'var(--ox)' }}>
                    {k === 'net' ? 'Net after perks' : k === 'oop' ? 'Cash out of pocket' : 'Expiring credits first'}
                  </button>
                ))}
              </div>
            )}
            {data.results.length === 0 && (
              <p style={{ ...small, marginTop: 8 }}>
                No hotels in the library for {data.trip.city} yet. Ask Claude to add {data.trip.city} hotels to the library.
                {data.libraryCities.length > 0 && <> Cities in the library now: {data.libraryCities.join(', ')}.</>}
              </p>
            )}
            {data.results.length > 0 && ranked.length === 0 && (
              <p style={{ ...small, marginTop: 8 }}>No open hotel credit fits these hotels for a {data.trip.nights}-night stay booked {data.trip.chargeDate}. Try booking on check-in day, or more nights.</p>
            )}
            {ranked.map((r, i) => <HotelCard key={r.hotel.id} rank={i + 1} r={r} trip={data.trip} onSaved={rerun} showCity={data.trip.city === 'All cities'}
              onFlex={d => { setCheckIn(d); run(data.trip.city, d, data.trip.nights, data.trip.chargeDate) }} />)}
            {unfit.length > 0 && (
              <p style={{ ...small, marginTop: 10 }}>
                No credit fits: {unfit.map(r => `${r.hotel.name} (${r.reason})`).join(' · ')}
              </p>
            )}
          </div>
          )}
        </>
      )}

      {data && data.saved.length > 0 && (
        <div style={box}>
          <h3 className='fr' style={{ fontSize: 18 }}>Saved trips</h3>
          <p style={{ ...small, marginTop: 4 }}>Credits stay held until the monthly Monarch check finds the statement credit. Nothing is booked from here.</p>
          {data.saved.map(t => (
            <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--sand)', paddingTop: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                <p style={{ fontSize: 14, fontWeight: 600 }}>{t.title}, {t.destination}</p>
                <p style={small}>{t.check_in} to {t.check_out} · {t.status === 'booked' ? 'Booked' : 'Saved'} · {money(t.target_cost_cents ?? 0)} out of pocket</p>
                <p style={small}>{(['planned', 'committed', 'posted'] as const).map(st => [st, t.trip_allocations.filter(a => a.status === st).reduce((s, a) => s + a.amount_cents, 0)] as const)
                  .filter(([, c]) => c > 0).map(([st, c]) => `${money(c)} ${st === 'planned' ? 'held' : st === 'committed' ? 'waiting on statement credit' : 'credit posted'}`).join(' · ')}</p>
                <p style={small}>{t.notes.replace(/^Trip Finder · /, '')}</p>
              </div>
              {t.status === 'planning' && (
                <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <button onClick={() => savedAction(t.id, 'PATCH')} style={{ ...btn, padding: '4px 10px', fontSize: 12 }}>I booked it</button>
                  <button onClick={() => savedAction(t.id, 'DELETE')} style={{ ...ghost, padding: '4px 10px', fontSize: 12 }}>Remove</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function shortCredit(name: string) {
  if (name.startsWith('Plat Lodging')) return 'FHR/THC'
  if (name === 'The Edit Hotel Credit') return 'Edit'
  if (name === '2026 Select Hotel Credit') return 'Select'
  if (name === 'Annual Hotel Benefit') return 'Citi hotel'
  if (name === 'Chase Travel Hotel Credit') return 'Chase Travel hotel'
  if (name === 'Hilton Resort Credit') return 'Hilton resort'
  return name
}

function HotelCard({ rank, r, trip, onSaved, onFlex, showCity }: { rank: number; r: HotelResult; trip: Resp['trip']; onSaved: () => void; onFlex: (d: string) => void; showCity?: boolean }) {
  const [open, setOpen] = useState(false)
  const [saveState, setSaveState] = useState<'' | 'saving' | 'saved' | 'err'>('')
  const o = r.best as Option
  async function save(x: Option) {
    setSaveState('saving')
    const res = await fetch('/api/trip-finder/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ city: r.hotel.city, check_in: trip.checkIn, check_out: trip.checkOut, nights: trip.nights, charge_date: trip.chargeDate,
        hotel: r.hotel.name, hotel_library_id: r.hotel.id, program: x.program, out_of_pocket_cents: x.outOfPocketCents, bookings: x.bookings }),
    }).then(j => j.json()).catch(() => ({ ok: false }))
    if (res.ok) { setSaveState('saved'); onSaved() } else setSaveState('err')
  }
  return (
    <div style={{ borderTop: '1px solid var(--sand)', paddingTop: 12, marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
          <p style={{ fontSize: 15, fontWeight: 600 }}>{rank}. {r.hotel.name}{showCity ? `, ${r.hotel.city}` : ''}
            {o.burnsExpiringCents > 0 && <span style={{ marginLeft: 8, fontSize: 11, padding: '2px 8px', borderRadius: 999, background: '#fef3c7', color: '#92400e' }}>Burns {money(o.burnsExpiringCents)} expiring</span>}
          </p>
          <OptionLine o={o} />
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ fontSize: 22, fontWeight: 700, color: o.netCents <= 0 ? '#166534' : 'var(--ink, #111)' }}>{money(o.netCents)}</p>
          <p style={small}>net after perks · {money(o.outOfPocketCents)} out of pocket</p>
        </div>
      </div>
      <p style={{ fontSize: 12, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
        {money(o.totalCents)} stay − {money(o.creditsCents)} credits = <b>{money(o.outOfPocketCents)}</b> out of pocket
        {o.perkCents > 0 && <> − ~{money(o.perkCents)} perks = <b>{money(o.netCents)}</b> net</>}
      </p>
      {r.flex && r.flex.length > 0 && (
        <p style={{ ...small, marginTop: 4 }}>Cheaper nearby: {r.flex.map((f, i) => (
          <span key={f.checkIn}>{i > 0 && ' · '}<button onClick={() => onFlex(f.checkIn)} style={{ ...link, fontSize: 12, background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>{f.checkIn}</button> {money(f.netCents)} net</span>
        ))}</p>
      )}
      <QuickPrice hotel={r.hotel.name} hotelId={r.hotel.id} program={o.program} trip={trip} onSaved={onSaved} />
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 6 }}>
        <a href={o.bookUrl} target='_blank' rel='noopener noreferrer' style={link}>Book on {PROGRAM_LABEL[o.program]}</a>
        {o.checker && <a href={o.checker.url} target='_blank' rel='noopener noreferrer' style={link}>Check on {o.checker.label}</a>}
        {o.cashUrl && <a href={o.cashUrl} target='_blank' rel='noopener noreferrer' style={link}>Cash rate</a>}
        <button onClick={() => save(o)} disabled={saveState === 'saving' || saveState === 'saved'} style={{ ...link, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
          {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : saveState === 'err' ? 'Save failed, retry' : 'Save trip'}
        </button>
        <button onClick={() => setOpen(v => !v)} style={{ ...link, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
          {open ? 'Hide' : `Other ways${r.others.length ? ` (${r.others.length})` : ''} · other prices`}
        </button>
      </div>
      {open && (
        <div style={{ marginTop: 8, paddingLeft: 12, borderLeft: '3px solid var(--sand)' }}>
          {r.others.map(x => (
            <div key={x.program} style={{ marginBottom: 8 }}>
              <p style={{ fontSize: 13, fontWeight: 600 }}>{PROGRAM_LABEL[x.program]}: {money(x.netCents)} net · {money(x.outOfPocketCents)} out of pocket</p>
              <OptionLine o={x} />
            </div>
          ))}
          <RateForm hotel={r.hotel.name} hotelId={r.hotel.id} trip={trip} onSaved={onSaved} />
        </div>
      )}
    </div>
  )
}

function OptionLine({ o }: { o: Option }) {
  return (
    <div style={{ marginTop: 2 }}>
      <p style={small}>
        {PROGRAM_LABEL[o.program]} · {money(o.nightlyCents)}/night, {money(o.totalCents)} total · {o.rateSource}
        {o.rateConfidence === 'LOW' ? ' (low confidence)' : ''}
      </p>
      {o.bookings.map((b, i) => (
        <p key={i} style={small}>
          {o.bookings.length > 1 ? `Booking ${i + 1}: ` : ''}{b.nights} night{b.nights > 1 ? 's' : ''} on {ownerName(b.owner)}&apos;s {b.card}, {money(b.creditCents)} {shortCredit(b.credit)} credit
          {b.selectCents > 0 ? ` + ${money(b.selectCents)} Select` : ''}
          {b.daysLeft != null && b.daysLeft <= EXPIRING_DAYS ? ` · expires in ${b.daysLeft} days` : ''}
        </p>
      ))}
      {o.perkCents > 0 && <p style={small}>Perks ~{money(o.perkCents)}: {o.perkNote}</p>}
      {o.travelHintCents > 0 && <p style={small}>The Reserve $300 travel credit could cover {money(o.travelHintCents)} more (use last).</p>}
      {o.notes.map((n, i) => <p key={i} style={{ ...small, color: '#b45309' }}>{n}</p>)}
    </div>
  )
}

/** One box, Enter to save: the price you just saw on MaxFHR / EditMaxxer / the portal for the top option. */
function QuickPrice({ hotel, hotelId, program, trip, onSaved }: { hotel: string; hotelId: string; program: Program; trip: Resp['trip']; onSaved: () => void }) {
  const [v, setV] = useState('')
  const [state, setState] = useState<'' | 'saving' | 'err'>('')
  const label = program === 'fhr' || program === 'thc' ? 'MaxFHR or Amex' : program === 'edit' ? 'EditMaxxer or Chase' : PROGRAM_LABEL[program]
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const n = parseFloat(v.replace(/[$,]/g, ''))
    if (!(n > 0)) return
    setState('saving')
    const r = await fetch('/api/trip-finder/rate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotel_name: hotel, hotel_library_id: hotelId, check_in: trip.checkIn, check_out: trip.checkOut,
        program, nightly_usd: n, source: `Entered from ${label}` }),
    }).then(x => x.json()).catch(() => ({ ok: false }))
    if (r.ok) { setV(''); setState(''); onSaved() } else setState('err')
  }
  return (
    <form onSubmit={save} style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
      <input value={v} onChange={e => setV(e.target.value)} inputMode='decimal' placeholder={`${PROGRAM_LABEL[program]} $/night`}
        style={{ ...input, padding: '4px 8px', fontSize: 12, width: 150 }} />
      <button type='submit' disabled={state === 'saving'} style={{ ...ghost, padding: '4px 10px', fontSize: 12 }}>{state === 'saving' ? 'Saving…' : 'Save price'}</button>
      {state === 'err' && <span style={{ fontSize: 12, color: '#b91c1c' }}>Didn&apos;t save</span>}
    </form>
  )
}

function RateForm({ hotel, hotelId, trip, onSaved }: { hotel: string; hotelId: string; trip: Resp['trip']; onSaved: () => void }) {
  const [program, setProgram] = useState<string>('fhr')
  const [nightly, setNightly] = useState('')
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  async function save() {
    setBusy(true); setMsg('')
    try {
      const r = await fetch('/api/trip-finder/rate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_name: hotel, hotel_library_id: hotelId, check_in: trip.checkIn, check_out: trip.checkOut,
          program, nightly_usd: parseFloat(nightly), source: source || `Entered by hand (${PROGRAM_LABEL[program as Program] ?? 'cash'})`,
        }),
      })
      const j = await r.json()
      if (!j.ok) throw new Error(j.error)
      setNightly(''); setSource(''); onSaved()
    } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
      <select value={program} onChange={e => setProgram(e.target.value)} style={input}>
        {RATE_PROGRAMS.map(p => <option key={p.v} value={p.v}>{p.l}</option>)}
      </select>
      <input value={nightly} onChange={e => setNightly(e.target.value)} placeholder='$ per night, taxes in' inputMode='decimal' style={{ ...input, width: 150 }} />
      <input value={source} onChange={e => setSource(e.target.value)} placeholder='Where (e.g. MaxFHR)' style={{ ...input, width: 150 }} />
      <button onClick={save} disabled={busy || !(parseFloat(nightly) > 0)} style={btn}>{busy ? 'Saving…' : 'Save price'}</button>
      {msg && <span style={{ fontSize: 12, color: '#b91c1c' }}>{msg}</span>}
    </div>
  )
}
