/**
 * Trip Finder — pure logic (no DB). Shared by /api/trip-finder and the tab.
 *
 *   parseAsk("2 nights in Austin, Jan 15")  -> { city, checkIn, nights }
 *   rankOptions(credits, hotels, rates, ...) -> best way to book each hotel
 *
 * Credits come from hotel_credit_snapshot(charge_date) so the rules (period,
 * per-booking cap, min nights, which credits are open) live in one place: SQL.
 * Hotel credits always rank ahead of the Sapphire Reserve $300 travel credit,
 * which is only shown as a leftover hint, never counted in the ranking.
 */

export type SnapshotRow = {
  priority: number; owner: string; card: string; credit: string; program: string; portal: string
  amount_cents: number; used_cents: number; remaining_cents: number
  per_booking_cap_cents: number; min_nights: number
  period_key: string; period_end: string; days_left: number; note: string | null
  credit_id?: string | null
}

/** An open free-night certificate (Hilton Aspire, IHG Premier, Marriott Boundless). */
export type CertRow = {
  id: string; name: string; owner: string; card: string
  brand: 'hilton' | 'ihg' | 'marriott'
  expires: string; days_left: number; issue_year: number
}

export type LibHotel = {
  id: string; name: string; city: string; state: string | null
  program_fhr: boolean | null; program_thc: boolean | null; program_edit: boolean | null
  program_ihg: boolean | null; program_hilton: boolean | null; program_marriott: boolean | null
  rate_low_cents: number | null; rate_high_cents: number | null
  verification_notes: string | null
}

export type RateRow = {
  hotel_name: string; program: string; check_in: string; check_out: string
  rate_low_cents: number | null; rate_high_cents: number | null
  rate_source: string | null; rate_confidence: string | null
  booking_url: string | null; researched_at: string; raw_json?: unknown
}

export type Program = 'fhr' | 'thc' | 'edit' | 'citi_travel' | 'csp_hotel' | 'cert'

export const PROGRAM_LABEL: Record<Program, string> = {
  fhr: 'Amex FHR', thc: 'Amex THC', edit: 'Chase The Edit', citi_travel: 'Citi Travel', csp_hotel: 'Chase Travel',
  cert: 'Free night cert',
}

/** Where to book. Plain portal home pages: no guessed deep links. */
export const PORTAL_URL: Record<Program, string> = {
  fhr: 'https://www.americanexpress.com/en-us/travel/fine-hotels-resorts/',
  thc: 'https://www.amextravel.com/',
  edit: 'https://travel.chase.com/',
  citi_travel: 'https://www.cititravel.com/',
  csp_hotel: 'https://travel.chase.com/',
  cert: 'https://www.hilton.com/',
}

export const CERT_URL: Record<CertRow['brand'], string> = {
  hilton: 'https://www.hilton.com/', ihg: 'https://www.ihg.com/', marriott: 'https://www.marriott.com/',
}

/** A credit that expires within this many days is "use it or lose it". */
export const EXPIRING_DAYS = 45

/** Free-to-open rate checkers (manual: MaxFHR date search is paid, EditMaxxer blocks automated traffic). */
export const CHECKER_URL: Partial<Record<Program, { label: string; url: string }>> = {
  fhr: { label: 'MaxFHR', url: 'https://maxfhr.com/' },
  thc: { label: 'MaxFHR', url: 'https://maxfhr.com/' },
  edit: { label: 'EditMaxxer', url: 'https://www.nextcard.com/tools/chase-edit-hotel-map' },
}

/** Snapshot `program` value that funds each booking program. */
const FUNDED_BY: Record<Exclude<Program, 'cert'>, string> = {
  fhr: 'fhr/thc', thc: 'fhr/thc', edit: 'edit', citi_travel: 'citi_travel', csp_hotel: 'csp_hotel',
}

/** Estimated perk value. Breakfast for two ~ $60/night (same rule as the rate prompt). */
const BREAKFAST_PER_NIGHT = 6000
const SELECT_BRANDS = /(intercontinental|kimpton|ihg|regent|six senses|vignette|hotel indigo|omni|montage|pendry|virgin|minor|anantara|avani|pan pacific)/i

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return isoDay(d)
}

/** "2 nights in Austin, Jan 15" / "Austin Jan 15 for 3 nights" / "Dallas 2027-02-12 2n". */
export function parseAsk(text: string, today: Date): { city: string; checkIn: string; nights: number } | null {
  const t = text.trim()
  if (!t) return null
  const nm = t.match(/(\d+)\s*(?:nights?|n)\b/i)
  const nights = nm ? Math.max(1, parseInt(nm[1], 10)) : 1

  let checkIn: string | null = null
  let dateSpan: string | null = null
  const iso = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/)
  const md = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?/i)
  const slash = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)
  if (iso) { checkIn = iso[0]; dateSpan = iso[0] }
  else if (md) {
    const m = MONTHS.indexOf(md[1].slice(0, 3).toLowerCase())
    const day = parseInt(md[2], 10)
    let y = md[3] ? parseInt(md[3], 10) : today.getFullYear()
    let d = new Date(y, m, day, 12)
    if (!md[3] && d < new Date(today.getFullYear(), today.getMonth(), today.getDate())) d = new Date(++y, m, day, 12)
    checkIn = isoDay(d); dateSpan = md[0]
  } else if (slash) {
    const m = parseInt(slash[1], 10) - 1, day = parseInt(slash[2], 10)
    let y = slash[3] ? parseInt(slash[3].length === 2 ? '20' + slash[3] : slash[3], 10) : today.getFullYear()
    let d = new Date(y, m, day, 12)
    if (!slash[3] && d < new Date(today.getFullYear(), today.getMonth(), today.getDate())) d = new Date(++y, m, day, 12)
    checkIn = isoDay(d); dateSpan = slash[0]
  }
  if (!checkIn) return null

  let rest = t
  if (nm) rest = rest.replace(nm[0], ' ')
  if (dateSpan) rest = rest.replace(dateSpan, ' ')
  const inMatch = rest.match(/\bin\s+([A-Za-z .'-]+)/i)
  let city = (inMatch ? inMatch[1] : rest)
    .replace(/\b(for|in|on|at|from|starting|check[- ]?in|stay|weekend)\b/gi, ' ')
    .replace(/[^A-Za-z .'-]/g, ' ').replace(/\s+/g, ' ').trim()
  city = city.replace(/[ ,.]+$/, '')
  if (!city) return null
  return { city, checkIn, nights }
}

function propertyCreditCents(h: LibHotel): number {
  const m = h.verification_notes?.match(/Property credit \$(\d+)/i)
  return m ? parseInt(m[1], 10) * 100 : 10000
}

export type Booking = {
  nights: number; card: string; owner: string; credit: string
  creditCents: number; selectCents: number
  creditId: string | null; certId: string | null; daysLeft: number | null
  periodKey: string | null; selectCreditId: string | null; selectPeriodKey: string | null
}

export type Option = {
  hotel: string; hotelId: string; program: Program
  nightlyCents: number; totalCents: number
  rateSource: string; rateConfidence: string; rateFresh: boolean; cashUrl: string | null
  bookings: Booking[]
  creditsCents: number; outOfPocketCents: number
  perkCents: number; perkNote: string; netCents: number
  burnsExpiringCents: number
  travelHintCents: number
  bookUrl: string; checker: { label: string; url: string } | null
  notes: string[]
}

export type FlexDate = { checkIn: string; netCents: number; outOfPocketCents: number; program: Program }
export type HotelResult = { hotel: LibHotel; best: Option | null; others: Option[]; reason?: string; flex?: FlexDate[] }

type Rate = { nightly: number; source: string; confidence: string; fresh: boolean; cashProxy: boolean; url: string | null }

function pickRate(h: LibHotel, program: Program, rates: RateRow[]): Rate | null {
  const mine = rates.filter(r => r.hotel_name.toLowerCase() === h.name.toLowerCase())
  const exact = mine.find(r => r.program === program) ?? mine.find(r => r.program === 'cash')
  if (exact && exact.rate_low_cents != null) {
    return {
      nightly: exact.rate_low_cents,
      source: exact.program === program ? `${exact.rate_source ?? 'portal'} (${PROGRAM_LABEL[program]} rate)` : `${exact.rate_source ?? 'cash'} cash rate`,
      confidence: exact.rate_confidence ?? 'MEDIUM',
      fresh: true, cashProxy: exact.program !== program, url: exact.booking_url,
    }
  }
  if (h.rate_low_cents != null) {
    return { nightly: h.rate_low_cents, source: 'Library estimate (past stays, other dates)', confidence: 'LOW', fresh: false, cashProxy: true, url: null }
  }
  return null
}

function programsFor(h: LibHotel): Exclude<Program, 'cert'>[] {
  const p: Exclude<Program, 'cert'>[] = []
  if (h.program_fhr) p.push('fhr')
  if (h.program_thc) p.push('thc')
  if (h.program_edit) p.push('edit')
  p.push('citi_travel', 'csp_hotel')   // any hotel on those portals
  return p
}

function hotelBrand(h: LibHotel): CertRow['brand'] | null {
  if (h.program_hilton) return 'hilton'
  if (h.program_ihg) return 'ihg'
  if (h.program_marriott) return 'marriott'
  return null
}

/**
 * Best split of the stay into separate bookings, one credit each.
 * Most credit applied wins; among equal amounts, the credit that expires
 * soonest burns first.
 */
function planBookings(program: Exclude<Program, 'cert'>, nights: number, nightly: number, credits: SnapshotRow[], h: LibHotel): Booking[] {
  const funded = credits.filter(c => c.program === FUNDED_BY[program] && c.remaining_cents > 0)
  if (funded.length === 0) return []
  const minN = Math.max(program === 'thc' ? 2 : 1, funded[0].min_nights)
  if (nights < minN) return []

  const selects = credits.filter(c => c.credit === '2026 Select Hotel Credit' && c.remaining_cents > 0)
  const selectOk = program === 'edit' && (h.program_ihg || SELECT_BRANDS.test(h.name))

  let best: Booking[] = []
  let bestCents = -1
  const maxK = Math.min(funded.length, Math.floor(nights / minN))
  for (let k = 1; k <= maxK; k++) {
    const base = Math.floor(nights / k), extra = nights % k
    const cost = nightly * base
    const order = funded.slice().sort((a, b) =>
      Math.min(b.remaining_cents, b.per_booking_cap_cents, cost) - Math.min(a.remaining_cents, a.per_booking_cap_cents, cost) ||
      a.period_end.localeCompare(b.period_end))
    const bookings: Booking[] = []
    for (let i = 0; i < k; i++) {
      const n = base + (i < extra ? 1 : 0)
      const c = order[i]
      const bCost = nightly * n
      const creditCents = Math.min(c.remaining_cents, c.per_booking_cap_cents, bCost)
      const sel = selectOk ? selects.find(s => s.card === c.card && s.owner === c.owner) : undefined
      const selectCents = sel ? Math.min(sel.remaining_cents, sel.per_booking_cap_cents, bCost - creditCents) : 0
      bookings.push({ nights: n, card: c.card, owner: c.owner, credit: c.credit, creditCents, selectCents,
        creditId: c.credit_id ?? null, certId: null, daysLeft: c.days_left, periodKey: c.period_key,
        selectCreditId: selectCents > 0 ? sel?.credit_id ?? null : null, selectPeriodKey: selectCents > 0 ? sel?.period_key ?? null : null })
    }
    const total = bookings.reduce((s, b) => s + b.creditCents + b.selectCents, 0)
    if (total > bestCents) { best = bookings; bestCents = total }
  }
  return best
}

function finish(o: Omit<Option, 'outOfPocketCents' | 'netCents' | 'burnsExpiringCents'>): Option {
  const oop = Math.max(0, o.totalCents - o.creditsCents)
  const burns = o.bookings.reduce((s, b) => s + (b.daysLeft != null && b.daysLeft <= EXPIRING_DAYS ? b.creditCents + b.selectCents : 0), 0)
  return { ...o, outOfPocketCents: oop, netCents: oop - o.perkCents, burnsExpiringCents: burns }
}

export function rankOptions(
  credits: SnapshotRow[], hotels: LibHotel[], rates: RateRow[], nights: number,
  certs: CertRow[] = [], checkIn?: string,
): HotelResult[] {
  const travel = credits.filter(c => c.program === 'travel' && c.remaining_cents > 0)
  const results: HotelResult[] = hotels.map(h => {
    const opts: Option[] = []
    let reason = ''
    for (const program of programsFor(h)) {
      const rate = pickRate(h, program, rates)
      if (!rate) { reason = 'No rate yet'; continue }
      const bookings = planBookings(program, nights, rate.nightly, credits, h)
      if (bookings.length === 0) continue
      const total = rate.nightly * nights
      const creditsCents = bookings.reduce((s, b) => s + b.creditCents + b.selectCents, 0)

      let perk = 0
      const perkParts: string[] = []
      if (program === 'fhr' || program === 'edit') {
        const pc = (program === 'edit' ? 10000 : propertyCreditCents(h)) * bookings.length
        perk += pc + BREAKFAST_PER_NIGHT * nights
        perkParts.push(`$${pc / 100} property credit`, `breakfast for 2 ~$${(BREAKFAST_PER_NIGHT * nights) / 100}`)
      } else if (program === 'thc') {
        const pc = propertyCreditCents(h) * bookings.length
        perk += pc
        perkParts.push(`$${pc / 100} property credit`)
      }

      const notes: string[] = []
      if (bookings.length > 1) notes.push(`${bookings.length} separate bookings, one card each. Ask the hotel to keep them separate so each keeps its perks.`)
      if (bookings.some(b => b.selectCents > 0)) notes.push('Select Hotel credit stacks on this Edit booking only at IHG, Omni, Montage, Pendry, Virgin, Minor or Pan Pacific (ends Dec 31, 2026).')
      if (program === 'fhr' && checkIn && checkIn >= '2027-01-01' && bookings.some(b => b.nights === 1)) notes.push('Amex has not confirmed that a 1-night FHR stay in 2027 still earns the credit when booked in 2026. Safer: keep 1-night FHR stays inside 2026.')
      if (!rate.fresh) notes.push('Price is an old estimate. Check the portal before booking.')
      else if (rate.cashProxy && program !== 'citi_travel' && program !== 'csp_hotel') notes.push(`Cash rate used. Confirm the ${PROGRAM_LABEL[program]} price before booking.`)
      const oopEst = Math.max(0, total - creditsCents)
      const reserveTravel = program === 'edit'
        ? travel.find(t => bookings.some(b => b.card === t.card && b.owner === t.owner))
        : undefined

      opts.push(finish({
        hotel: h.name, hotelId: h.id, program,
        nightlyCents: rate.nightly, totalCents: total,
        rateSource: rate.source, rateConfidence: rate.confidence, rateFresh: rate.fresh, cashUrl: rate.url,
        bookings, creditsCents, perkCents: perk, perkNote: perkParts.join(' + '),
        travelHintCents: reserveTravel && oopEst > 0 ? Math.min(oopEst, reserveTravel.remaining_cents) : 0,
        bookUrl: PORTAL_URL[program], checker: CHECKER_URL[program] ?? null,
        notes,
      }))
    }

    // Free night certs: one cert covers one night at a hotel of its brand.
    const brand = hotelBrand(h)
    const cert = brand ? certs.filter(c => c.brand === brand && (!checkIn || checkIn < c.expires))
      .sort((a, b) => a.expires.localeCompare(b.expires))[0] : undefined
    const rate = cert ? pickRate(h, 'cert', rates) : null
    if (cert && rate) {
      const notes = ['Needs a standard award room on the brand site.']
      if (brand === 'ihg') notes.push('IHG cert covers up to 40k points a night.')
      if (brand === 'marriott') notes.push('Marriott cert covers up to 35k points a night.')
      if (nights > 1) notes.push(`Other ${nights - 1} night${nights > 2 ? 's' : ''} paid in cash or points.`)
      if (!rate.fresh) notes.push('Price is an old estimate.')
      opts.push(finish({
        hotel: h.name, hotelId: h.id, program: 'cert',
        nightlyCents: rate.nightly, totalCents: rate.nightly * nights,
        rateSource: rate.source, rateConfidence: rate.confidence, rateFresh: rate.fresh, cashUrl: rate.url,
        bookings: [{ nights: 1, card: cert.card, owner: cert.owner, credit: cert.name, creditCents: rate.nightly, selectCents: 0,
          creditId: null, certId: cert.id, daysLeft: cert.days_left, periodKey: String(cert.issue_year), selectCreditId: null, selectPeriodKey: null }],
        creditsCents: rate.nightly, perkCents: 0, perkNote: '', travelHintCents: 0,
        bookUrl: CERT_URL[cert.brand], checker: null, notes,
      }))
    }

    opts.sort((a, b) => a.netCents - b.netCents || b.burnsExpiringCents - a.burnsExpiringCents || a.outOfPocketCents - b.outOfPocketCents)
    return { hotel: h, best: opts[0] ?? null, others: opts.slice(1), reason: opts.length ? undefined : (reason || 'No open credit fits this stay') }
  })
  return results.sort((a, b) =>
    (a.best ? 0 : 1) - (b.best ? 0 : 1) ||
    (a.best && b.best ? a.best.netCents - b.best.netCents : 0))
}
