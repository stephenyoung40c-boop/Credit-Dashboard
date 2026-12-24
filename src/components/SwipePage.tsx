'use client'

/**
 * SwipePage — which card to use for a purchase, by category.
 * Open credits that fit the purchase come first (hotel credits before the
 * general travel credit), then cards ranked by points earned.
 * Rates and credit rules live in Supabase: app_content row
 * 'credit-dashboard-swipe'. Point values come from the Points tab.
 */

import { useEffect, useMemo, useState } from 'react'
import type { Card, PointsAccount } from '@/types/db'
import type { EnrichedCredit } from '@/types/enriched'
import type { PeriodType } from '@/lib/period-key'
import { periodEnd } from '@/lib/deadlines'
import { cardLabel } from '@/lib/card-label'
import { howToUse } from '@/components/BenefitsGuidePage'

type Cat = 'dining' | 'grocery' | 'gas' | 'flights' | 'hotels' | 'car' | 'transit' | 'streaming' | 'other'

const CATS: { id: Cat; label: string; icon: string }[] = [
  { id: 'dining',    label: 'Dining',     icon: '🍽' },
  { id: 'grocery',   label: 'Groceries',  icon: '🛒' },
  { id: 'gas',       label: 'Gas',        icon: '⛽' },
  { id: 'flights',   label: 'Flights',    icon: '✈️' },
  { id: 'hotels',    label: 'Hotels',     icon: '🏨' },
  { id: 'car',       label: 'Rental car', icon: '🚗' },
  { id: 'transit',   label: 'Rides, parking', icon: '🚕' },
  { id: 'streaming', label: 'Streaming',  icon: '📺' },
  { id: 'other',     label: 'Everything else', icon: '🧾' },
]

type Rate = { x: number; note?: string; next?: { from: string; x: number; note?: string } }
type Product = { name: string; match: string; base: number; rates: Partial<Record<Cat, Rate>> }
type CreditRule = { match: string; cats: Cat[]; where?: string; order?: number; next?: { from: string; where: string } }
/** Row 'credit-dashboard-swipe' in app_content. */
export type SwipeData = { checked: string; products: Product[]; credits: CreditRule[] }
export type TripHold = { credit_id: string; period_key: string | null; held_cents: number }

/** Where a credit with no rule of its own shows up, by its dashboard category. */
const CATEGORY_CATS: Record<string, Cat[]> = { hotel: ['hotels'], dining: ['dining'] }

const FALLBACK_CPP: Record<string, number> = { amex: 1, chase: 1, citi: 1, southwest: 1.3, marriott: 0.7, hilton: 0.5, ihg: 0.5 }

const pct = (v: number) => `${v % 1 === 0 ? v : v.toFixed(1)}%`

const usd = (cents: number) => '$' + (cents % 100 === 0 ? (cents / 100).toLocaleString() : (cents / 100).toFixed(2))

export default function SwipePage({ cards, credits, pointsAccounts, data, holds, today }: {
  cards: Card[]; credits: EnrichedCredit[]; pointsAccounts: PointsAccount[]
  data: SwipeData | null; holds: TripHold[]; today: string
}) {
  const ymd = today.slice(0, 10)
  const [owner, setOwner] = useState<'stephen' | 'katie'>('stephen')
  const [cat, setCat] = useState<Cat>('dining')

  useEffect(() => {
    try {
      const o = localStorage.getItem('swipe-owner')
      if (o === 'stephen' || o === 'katie') setOwner(o)
    } catch {}
  }, [])
  const pickOwner = (o: 'stephen' | 'katie') => {
    setOwner(o)
    try { localStorage.setItem('swipe-owner', o) } catch {}
  }

  const ranked = useMemo(() => {
    const mine = cards.filter(c => c.owner === owner)
    const rows: { name: string; x: number; back: number; note?: string }[] = []
    for (const p of data?.products ?? []) {
      const card = mine.find(c => c.display_name.startsWith(p.match))
      if (!card) continue
      const cpp = pointsAccounts.find(a => a.owner === owner && a.network === card.network)?.value_per_point_cents
        ?? FALLBACK_CPP[card.network] ?? 1
      const set: Rate = p.rates[cat] ?? { x: p.base }
      const r = set.next && ymd >= set.next.from ? set.next : set
      rows.push({ name: p.name, x: r.x, back: r.x * cpp, note: r.note })
    }
    return rows.sort((a, b) => b.back - a.back || (a.note ? 1 : 0) - (b.note ? 1 : 0))
  }, [cards, pointsAccounts, data, owner, cat, ymd])

  // Open credits that fit this purchase, one row per credit and period with its cards listed.
  const open = useMemo(() => {
    const now = new Date(today)
    const groups = new Map<string, { name: string; where: string | null; order: number; end: Date; total: number; cards: string[] }>()
    for (const c of credits) {
      const card = cards.find(k => k.id === c.card_id)
      if (!card || card.owner !== owner) continue
      const rule = data?.credits.find(r => c.name.startsWith(r.match))
      if (!(rule?.cats ?? CATEGORY_CATS[c.category] ?? ['other']).includes(cat)) continue
      const held = holds.filter(h => h.credit_id === c.id && (h.period_key === null || h.period_key === c.period_key))
        .reduce((sum, h) => sum + h.held_cents, 0)
      const left = c.remaining_cents - held
      const end = periodEnd(c.period_type as PeriodType, now, {
        anniversaryMonth: card.anniversary_month, anniversaryDay: card.anniversary_day, endsPermanently: c.ends_permanently,
      })
      if (left <= 0 || !end) continue
      const label = `${cardLabel(card)}: ${usd(left)}`
      const key = `${c.name}|${c.period_type}`
      const g = groups.get(key)
      if (g) {
        g.total += left
        g.cards.push(label)
        if (end < g.end) g.end = end
      } else {
        const where = rule?.next && ymd >= rule.next.from ? rule.next.where : rule?.where
        groups.set(key, { name: c.name, where: where ?? howToUse(card, c.name), order: rule?.order ?? 1, end, total: left, cards: [label] })
      }
    }
    return Array.from(groups.values()).sort((a, b) => a.order - b.order || a.end.getTime() - b.end.getTime() || b.total - a.total)
  }, [cards, credits, data, holds, owner, cat, today, ymd])

  const chip = (active: boolean) => ({
    padding: '8px 12px', borderRadius: 999, fontSize: 13, cursor: 'pointer',
    border: '1px solid ' + (active ? 'var(--ink)' : 'var(--sand)'),
    background: active ? 'var(--ink)' : '#fff', color: active ? '#fff' : 'var(--ink)',
    whiteSpace: 'nowrap' as const,
  })

  const heading = { fontSize: 13, fontWeight: 700, margin: '0 0 8px' }

  if (!data) return <p style={{ fontSize: 14, color: 'var(--bark)' }}>Card rates didn’t load. Close and reopen the app.</p>

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        {(['stephen', 'katie'] as const).map(o => (
          <button key={o} onClick={() => pickOwner(o)} style={{ ...chip(owner === o), flex: 1 }}>
            {o === 'stephen' ? 'Stephen' : 'Katie'}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        {CATS.map(c => (
          <button key={c.id} onClick={() => setCat(c.id)} style={chip(cat === c.id)}>
            {c.icon} {c.label}
          </button>
        ))}
      </div>

      {open.length > 0 && (
        <>
          <h2 style={heading}>Open credits, use these first</h2>
          <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--sand)', overflow: 'hidden', marginBottom: 20 }}>
            {open.map((g, i) => (
              <div key={g.name + g.end.getTime()} style={{
                display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px',
                borderTop: i === 0 ? 'none' : '1px solid var(--sand)',
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 14, fontWeight: 600 }}>{g.name}</p>
                  {g.where && <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 2 }}>{g.where}</p>}
                  {g.cards.map(c => <p key={c} style={{ fontSize: 12, marginTop: 2 }}>{c}</p>)}
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <p style={{ fontSize: 15, fontWeight: 700, color: '#166534' }}>{usd(g.total)}</p>
                  <p style={{ fontSize: 12, color: 'var(--bark)' }}>
                    by {g.end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(g.end.getFullYear() !== Number(ymd.slice(0, 4)) && { year: 'numeric' }) })}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <h2 style={heading}>Then, most points</h2>
        </>
      )}

      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--sand)', overflow: 'hidden' }}>
        {ranked.map((r, i) => (
          <div key={r.name} style={{
            display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px',
            borderTop: i === 0 ? 'none' : '1px solid var(--sand)',
            background: i === 0 ? '#eef1f6' : '#fff',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 14, fontWeight: i === 0 ? 700 : 500 }}>
                {r.name}{i === 0 && <span style={{ fontSize: 11, color: 'var(--terra)', fontWeight: 700 }}> · BEST</span>}
              </p>
              {r.note && <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 2 }}>{r.note}</p>}
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <p style={{ fontSize: 15, fontWeight: 700 }}>{r.x}x</p>
              <p style={{ fontSize: 12, color: 'var(--bark)' }}>~{pct(r.back)} back</p>
            </div>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 11, color: 'var(--bark)', marginTop: 10 }}>
        Value uses your point values on the Points tab. Rates checked {new Date(data.checked + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.
      </p>
    </div>
  )
}
