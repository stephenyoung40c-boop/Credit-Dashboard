'use client'

/** Today-tab strip: open hotel credits, soonest deadline first, with a jump to Trip Finder. */

import type { Card } from '@/types/db'
import type { EnrichedCredit } from '@/types/enriched'
import { periodEnd, daysLeft } from '@/lib/deadlines'
import type { PeriodType } from '@/lib/period-key'

const LODGING = 'Plat Lodging Credit (FHR/THC/Luxe)'
const EDIT = 'The Edit Hotel Credit'
const SELECT = '2026 Select Hotel Credit'
const CITI = 'Annual Hotel Benefit'
const HOTEL_CREDIT_NAMES = [LODGING, EDIT, SELECT, CITI]

const money = (c: number) => '$' + Math.round(c / 100).toLocaleString()
const ownerName = (o: string) => (o === 'katie' ? 'Katie' : 'Stephen')
const box: React.CSSProperties = { background: '#fff', border: '1px solid var(--sand)', borderRadius: 12, padding: 16, marginBottom: 16 }

export default function HotelBurnPanel({ cards, credits, today: todayStr, onPlan }: {
  cards: Card[]
  credits: EnrichedCredit[]
  today: string
  onPlan: () => void
}) {
  const today = new Date(todayStr)
  const cardMap = new Map(cards.map(c => [c.id, c]))
  const groups = HOTEL_CREDIT_NAMES.map(name => {
    const open = credits.filter(c => c.name === name && c.remaining_cents > 0 &&
      !(c.ends_permanently && today > new Date(c.ends_permanently + 'T23:59:59')))
    if (open.length === 0) return null
    const first = open[0]
    const card = cardMap.get(first.card_id)
    const end = periodEnd(first.period_type as PeriodType, today, {
      anniversaryMonth: card?.anniversary_month, anniversaryDay: card?.anniversary_day, endsPermanently: first.ends_permanently,
    })
    const who = open.map(c => {
      const k = cardMap.get(c.card_id)
      return k ? `${ownerName(k.owner)} ${k.last4 ? '···' + k.last4 : ''} ${money(c.remaining_cents)}`.replace('  ', ' ') : ''
    }).filter(Boolean).join(' · ')
    return {
      name: name === LODGING ? 'Amex Lodging (FHR/THC)' : name === EDIT ? 'Chase The Edit' : name === SELECT ? 'Chase Select Hotel' : 'Citi Strata hotel',
      total: open.reduce((s, c) => s + c.remaining_cents, 0), who, days: end ? daysLeft(end, today) : null,
    }
  }).filter((g): g is NonNullable<typeof g> => g != null)

  if (groups.length === 0) return null
  const total = groups.reduce((s, g) => s + g.total, 0)

  return (
    <div style={{ ...box, borderColor: 'var(--ox)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h3 className="fr" style={{ fontSize: 18 }}>Hotel credits to burn — {money(total)}</h3>
          <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 2 }}>Counts by booking date. Prepay by the deadline; the stay can be later.</p>
        </div>
        <button onClick={onPlan} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: 'var(--ox)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
          Plan a stay
        </button>
      </div>
      <div style={{ marginTop: 10 }}>
        {groups.map(g => (
          <div key={g.name} style={{ display: 'flex', gap: 12, alignItems: 'baseline', padding: '8px 0', borderTop: '1px solid var(--sand)' }}>
            <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: g.days != null && g.days <= 21 ? '#fee2e2' : '#fef3c7', color: g.days != null && g.days <= 21 ? '#991b1b' : '#92400e', minWidth: 64, textAlign: 'center' }}>
              {g.days != null ? `${g.days}d left` : '—'}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 14, fontWeight: 500 }}>{g.name}</p>
              <p style={{ fontSize: 12, color: 'var(--bark)' }}>{g.who}</p>
            </div>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{money(g.total)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
