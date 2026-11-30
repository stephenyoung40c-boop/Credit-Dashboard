'use client'

/**
 * SwipePage — which card to use for a purchase, by category.
 * Earning rates are static program data (like the Benefits Guide), checked
 * against issuer pages and reviews on Nov 30, 2026. Point values come from
 * the Points tab (value_per_point_cents), so the ranking follows them.
 */

import { useEffect, useMemo, useState } from 'react'
import type { Card, PointsAccount } from '@/types/db'

type Cat = 'dining' | 'grocery' | 'gas' | 'flights' | 'hotels' | 'car' | 'streaming' | 'other'

const CATS: { id: Cat; label: string; icon: string }[] = [
  { id: 'dining',    label: 'Dining',     icon: '🍽' },
  { id: 'grocery',   label: 'Groceries',  icon: '🛒' },
  { id: 'gas',       label: 'Gas',        icon: '⛽' },
  { id: 'flights',   label: 'Flights',    icon: '✈️' },
  { id: 'hotels',    label: 'Hotels',     icon: '🏨' },
  { id: 'car',       label: 'Rental car', icon: '🚗' },
  { id: 'streaming', label: 'Streaming',  icon: '📺' },
  { id: 'other',     label: 'Everything else', icon: '🧾' },
]

type Rate = { x: number; note?: string }
type Product = { name: string; match: (c: Card) => boolean; rates: Partial<Record<Cat, Rate>>; base: number }

const PRODUCTS: Product[] = [
  { name: 'Chase Sapphire Reserve', match: c => c.display_name.startsWith('Chase Sapphire Reserve'), base: 1, rates: {
    dining: { x: 3 },
    flights: { x: 8, note: 'Book in Chase Travel (4x booked direct)' },
    hotels: { x: 8, note: 'Book in Chase Travel (4x booked direct)' },
    car: { x: 8, note: 'Book in Chase Travel' },
  } },
  { name: 'Chase Sapphire Preferred', match: c => c.display_name.startsWith('Chase Sapphire Preferred'), base: 1, rates: {
    dining: { x: 3 },
    grocery: { x: 3, note: 'Online grocery only, not Target, Walmart or clubs' },
    gas: { x: 3, note: 'Includes EV charging' },
    streaming: { x: 3 },
    flights: { x: 5, note: 'Book in Chase Travel (2x booked direct)' },
    hotels: { x: 5, note: 'Book in Chase Travel (2x booked direct)' },
    car: { x: 5, note: 'Book in Chase Travel (2x booked direct)' },
  } },
  { name: 'Amex Gold', match: c => c.display_name.startsWith('Amex Gold'), base: 1, rates: {
    dining: { x: 4, note: 'Up to $50k a year' },
    grocery: { x: 4, note: 'US supermarkets, up to $25k a year' },
    flights: { x: 3, note: 'Direct with the airline or Amex Travel' },
    hotels: { x: 5, note: 'Prepaid in Amex Travel' },
    car: { x: 2, note: 'Prepaid in Amex Travel' },
  } },
  { name: 'Amex Platinum', match: c => c.display_name.startsWith('Amex Platinum'), base: 1, rates: {
    flights: { x: 5, note: 'Direct with the airline or Amex Travel' },
    hotels: { x: 5, note: 'Prepaid in Amex Travel (FHR, THC)' },
  } },
  { name: 'Citi Strata Elite', match: c => c.display_name.startsWith('Citi Strata Elite'), base: 1.5, rates: {
    dining: { x: 3, note: '6x Fri and Sat, 6 PM to 6 AM ET' },
    flights: { x: 6, note: 'Book in Citi Travel' },
    hotels: { x: 12, note: 'Book in Citi Travel' },
    car: { x: 12, note: 'Book in Citi Travel' },
  } },
  { name: 'Hilton Aspire', match: c => c.display_name.startsWith('Hilton Honors Aspire'), base: 3, rates: {
    dining: { x: 7, note: 'US restaurants' },
    flights: { x: 7, note: 'Direct with the airline or Amex Travel' },
    hotels: { x: 14, note: 'Hilton stays only' },
    car: { x: 7, note: 'Direct with select rental companies' },
  } },
  { name: 'IHG Premier', match: c => c.display_name.startsWith('IHG'), base: 3, rates: {
    dining: { x: 5 }, grocery: { x: 5 }, gas: { x: 5 },
    flights: { x: 5, note: 'Direct with the airline' },
    hotels: { x: 10, note: 'IHG stays only' },
    car: { x: 5, note: 'Direct with the rental company' },
  } },
  { name: 'Marriott Boundless', match: c => c.display_name.startsWith('Marriott'), base: 2, rates: {
    dining: { x: 3, note: 'First $6k a year across dining, grocery and gas' },
    grocery: { x: 3, note: 'First $6k a year across dining, grocery and gas' },
    gas: { x: 3, note: 'First $6k a year across dining, grocery and gas' },
    hotels: { x: 6, note: 'Marriott stays only' },
  } },
  { name: 'Southwest Premier', match: c => c.display_name.startsWith('Southwest'), base: 1, rates: {
    dining: { x: 2, note: 'First $8k a year across dining and grocery' },
    grocery: { x: 2, note: 'First $8k a year across dining and grocery' },
    flights: { x: 3, note: 'Southwest only' },
  } },
]

const FALLBACK_CPP: Record<string, number> = { amex: 1, chase: 1, citi: 1, southwest: 1.3, marriott: 0.7, hilton: 0.5, ihg: 0.5 }

const pct = (v: number) => `${v % 1 === 0 ? v : v.toFixed(1)}%`

export default function SwipePage({ cards, pointsAccounts }: { cards: Card[]; pointsAccounts: PointsAccount[] }) {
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
    for (const p of PRODUCTS) {
      const card = mine.find(p.match)
      if (!card) continue
      const cpp = pointsAccounts.find(a => a.owner === owner && a.network === card.network)?.value_per_point_cents
        ?? FALLBACK_CPP[card.network] ?? 1
      const r = p.rates[cat] ?? { x: p.base }
      rows.push({ name: p.name, x: r.x, back: r.x * cpp, note: r.note })
    }
    return rows.sort((a, b) => b.back - a.back || (a.note ? 1 : 0) - (b.note ? 1 : 0))
  }, [cards, pointsAccounts, owner, cat])

  const chip = (active: boolean) => ({
    padding: '8px 12px', borderRadius: 999, fontSize: 13, cursor: 'pointer',
    border: '1px solid ' + (active ? 'var(--ink)' : 'var(--sand)'),
    background: active ? 'var(--ink)' : '#fff', color: active ? '#fff' : 'var(--ink)',
    whiteSpace: 'nowrap' as const,
  })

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

      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--sand)', overflow: 'hidden' }}>
        {ranked.map((r, i) => (
          <div key={r.name} style={{
            display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px',
            borderTop: i === 0 ? 'none' : '1px solid var(--sand)',
            background: i === 0 ? '#fdf8f2' : '#fff',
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
        Value uses your point values on the Points tab. Rates checked Nov 30, 2026.
      </p>
    </div>
  )
}
