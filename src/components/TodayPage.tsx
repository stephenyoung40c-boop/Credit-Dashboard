'use client'

/**
 * TodayPage — the v4 landing view.
 *
 *  1. Utilization scoreboard: annual value, captured YTD, per-owner split
 *  2. Card ROI: captured value vs annual fee per card
 *  3. Action queue: every unused, non-autopilot credit in the current
 *     period, ranked by deadline → value. One-tap mark-used with undo.
 */

import { useMemo, useState } from 'react'
import { cardLabel } from '@/lib/card-label'
import type { Card } from '@/types/db'
import type { EnrichedCredit } from '@/types/enriched'
import { periodEnd, daysLeft, urgency, Urgency } from '@/lib/deadlines'
import type { PeriodType } from '@/lib/period-key'
import PartialUseEditor from '@/components/PartialUseEditor'
import { HIDDEN_ON_TODAY } from '@/lib/today-hidden'


export type TripProtection = {
  id: string
  booking_type: string
  hotel_name: string | null
  city: string | null
  check_in: string | null
  check_out: string | null
  total_cents: number | null
  credits_used_cents: number | null
  uncovered_fees_cents: number | null
  uncovered_fees_detail: string | null
  refundable: boolean | null
  cancel_deadline: string | null
  days_to_cancel_deadline: number | null
  insurance_notes: string | null
  price_drop_cents: number | null
  claim_deadline: string | null
  stage: 'pretrip_due' | 'posttrip_due' | 'cancel_window_closing' | 'upcoming' | 'past'
}

const STAGE_LABEL: Record<TripProtection['stage'], { text: string; bg: string; fg: string }> = {
  cancel_window_closing: { text: 'Cancel window closing', bg: '#fee2e2', fg: '#991b1b' },
  pretrip_due:           { text: 'Trip soon', bg: '#fef3c7', fg: '#92400e' },
  posttrip_due:          { text: 'Check credits posted', bg: '#e0e7ff', fg: '#3730a3' },
  upcoming:              { text: 'Upcoming', bg: '#f1f5f9', fg: '#475569' },
  past:                  { text: 'Past', bg: '#f1f5f9', fg: '#475569' },
}

const fmt = (cents: number) => '$' + Math.round(cents / 100).toLocaleString()
const fmtAmount = (cents: number) => {
  const d = cents / 100
  return d % 1 === 0 ? '$' + d.toLocaleString() : '$' + d.toFixed(2)
}

const URGENCY_STYLE: Record<Urgency, { bg: string; fg: string; label: string }> = {
  critical: { bg: '#fee2e2', fg: '#991b1b', label: 'd left' },
  soon:     { bg: '#fef3c7', fg: '#92400e', label: 'd left' },
  later:    { bg: '#f1f5f9', fg: '#475569', label: 'd left' },
}

type QueueItem = {
  credit: EnrichedCredit
  card: Card
  end: Date
  days: number
  urg: Urgency
}


export default function TodayPage({ cards, credits, trips = [], onToggle, onSetUsed, today: todayStr }: {
  cards: Card[]
  credits: EnrichedCredit[]
  trips?: TripProtection[]
  onToggle: (id: string, used: boolean) => void
  onSetUsed: (id: string, usedCents: number) => void
  today: string
}) {
  const today = useMemo(() => new Date(todayStr), [todayStr])
  const cardMap = useMemo(() => new Map(cards.map(c => [c.id, c])), [cards])
  const [justUsed, setJustUsed] = useState<Set<string>>(new Set())
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [editingId, setEditingId] = useState<string | null>(null)
  const toggleGroup = (name: string) =>
    setExpandedGroups(prev => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name); else next.add(name)
      return next
    })

  // ── Scoreboard math ─────────────────────────────────────────
  const counted = credits.filter(c => !c.single_instance || c.is_primary_instance)
  const totalAnnual = counted.reduce((s, c) => s + c.annual_value, 0)
  const capturedYtd = counted.reduce((s, c) => s + c.ytd_used_cents, 0)
  const pct = totalAnnual > 0 ? Math.round(capturedYtd / totalAnnual * 100) : 0

  const ownerStats = (owner: string) => {
    const ownerCards = new Set(cards.filter(c => c.owner === owner).map(c => c.id))
    const cs = counted.filter(c => ownerCards.has(c.card_id))
    const total = cs.reduce((s, c) => s + c.annual_value, 0)
    const used = cs.reduce((s, c) => s + c.ytd_used_cents, 0)
    return { total, used, pct: total > 0 ? Math.round(used / total * 100) : 0 }
  }
  const katie = ownerStats('katie')
  const stephen = ownerStats('stephen')

  // ── Left to use, per card ───────────────────────────────
  const cardLeft = useMemo(() => {
    return cards.map(card => {
      const cs = counted.filter(c => c.card_id === card.id)
      const used = cs.reduce((s, c) => s + c.ytd_used_cents, 0)
      const total = cs.reduce((s, c) => s + c.annual_value, 0)
      return { card, used, total, left: Math.max(0, total - used) }
    }).filter(r => r.total > 0).sort((a, b) => b.left - a.left)
  }, [cards, counted])

  // ── Action queue ────────────────────────────────────────────
  const queue: QueueItem[] = useMemo(() => {
    const items: QueueItem[] = []
    for (const c of credits) {
      if (c.autopilot) continue
      if (HIDDEN_ON_TODAY.has(c.name)) continue
      if (c.is_used && !justUsed.has(c.id)) continue
      if (c.single_instance && !c.is_primary_instance) continue
      const card = cardMap.get(c.card_id)
      if (!card) continue
      // Skip permanently-ended credits whose end date has passed
      if (c.ends_permanently && today > new Date(c.ends_permanently + 'T23:59:59')) continue
      const end = periodEnd(c.period_type as PeriodType, today, {
        anniversaryMonth: card.anniversary_month,
        anniversaryDay: card.anniversary_day,
        endsPermanently: c.ends_permanently,
      })
      if (!end) continue
      const d = daysLeft(end, today)
      items.push({ credit: c, card, end, days: d, urg: urgency(d) })
    }
    // Rank: deadline first, then value at stake descending
    items.sort((a, b) => a.days - b.days || b.credit.remaining_cents - a.credit.remaining_cents)
    return items
  }, [credits, cardMap, today, justUsed])

  const atStake = queue
    .filter(q => !q.credit.is_used)
    .reduce((s, q) => s + q.credit.remaining_cents, 0)
  const critical = queue.filter(q => q.urg === 'critical' && !q.credit.is_used)

  // ── Group same-name queue items (e.g. "Plat Lodging Credit (FHR/THC/Luxe)" x 6) ──
  // Order preserved from `queue` (already sorted by deadline → value); each
  // group surfaces at the position of its first (soonest) instance.
  type Group = { name: string; items: QueueItem[] }
  const groupedQueue: Group[] = useMemo(() => {
    const order: string[] = []
    const map = new Map<string, QueueItem[]>()
    for (const item of queue) {
      const key = item.credit.name
      if (!map.has(key)) { map.set(key, []); order.push(key) }
      map.get(key)!.push(item)
    }
    return order.map(name => ({ name, items: map.get(name)! }))
  }, [queue])

  const handleUse = (id: string) => {
    setJustUsed(prev => new Set(prev).add(id))
    onToggle(id, true)
  }
  const handleUndo = (id: string) => {
    setJustUsed(prev => { const n = new Set(prev); n.delete(id); return n })
    onToggle(id, false)
  }

  const dateFmt = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

  // Renders one instance row (used both for single-item groups and for
  // each item nested inside an expanded multi-instance group).
  const ItemRow = ({ credit, card, end, days, urg, nested }: QueueItem & { nested?: boolean }) => {
    const st = URGENCY_STYLE[urg]
    const used = credit.is_used
    const partial = !used && credit.used_cents > 0
    const editing = editingId === credit.id && !used
    return (
      <>
      <div className={`q-row${nested ? ' q-nested' : ''}`} style={{
        display: 'flex', alignItems: 'center', gap: 12,
        padding: nested ? '10px 16px 10px 40px' : '12px 16px',
        background: used ? 'rgba(22,101,52,.05)' : (nested ? '#fbf9f5' : '#fff'),
        borderTop: '1px solid var(--sand)',
      }}>
        <span style={{
          fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
          background: used ? '#dcfce7' : st.bg, color: used ? '#166534' : st.fg,
          flexShrink: 0, minWidth: 64, textAlign: 'center',
        }}>
          {used ? '✓ Used' : days === 0 ? 'Today!' : `${days}${st.label}`}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="q-name" style={{
            fontSize: 14, fontWeight: 500,
            textDecoration: used ? 'line-through' : 'none',
            color: used ? 'var(--bark)' : 'var(--ink)',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>
            {credit.name}
          </p>
          <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 1 }}>
            {card.owner === 'katie' ? 'Katie' : 'Stephen'} · {cardLabel(card)} · resets {dateFmt(end)}
            {partial && (
              <span style={{ color: '#b45309', fontWeight: 600 }}>
                {' '}· {fmtAmount(credit.used_cents)} of {fmtAmount(credit.amount_cents)} used
              </span>
            )}
          </p>
        </div>
        <span className="q-amt" style={{ fontSize: 14, fontWeight: 600, flexShrink: 0 }}>
          {fmtAmount(credit.remaining_cents > 0 ? credit.remaining_cents : credit.amount_cents)}
        </span>
        {used ? (
          <button className="q-undo" onClick={() => handleUndo(credit.id)} style={{
            fontSize: 12, padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
            background: 'transparent', border: '1px solid var(--sand)', color: 'var(--bark)', flexShrink: 0,
          }}>Undo</button>
        ) : (
          <div className="q-actions" style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 }}>
            <button onClick={() => handleUse(credit.id)} style={{
              fontSize: 12, fontWeight: 600, padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
              background: 'var(--ox)', border: 'none', color: '#fff',
            }}>Mark used</button>
            <button onClick={() => setEditingId(editing ? null : credit.id)} style={{
              fontSize: 11, padding: '4px 8px', borderRadius: 8, cursor: 'pointer',
              background: partial ? '#fef3c7' : 'transparent',
              border: `1px solid ${partial ? '#fde68a' : 'var(--sand)'}`,
              color: partial ? '#92400e' : 'var(--bark)', fontWeight: partial ? 600 : 400,
            }}>{partial ? 'Edit used' : 'Some used'}</button>
          </div>
        )}
      </div>
      {editing && (
        <PartialUseEditor
          amountCents={credit.amount_cents}
          usedCents={credit.used_cents}
          indent={nested ? 40 : 16}
          onSave={cents => { setEditingId(null); onSetUsed(credit.id, cents) }}
          onCancel={() => setEditingId(null)}
        />
      )}
      </>
    )
  }

  return (
    <div>
      <style dangerouslySetInnerHTML={{ __html: `
        @media (max-width: 767px) {
          .q-row { flex-wrap: wrap; row-gap: 8px !important; padding: 12px 14px !important; }
          .q-row.q-nested { padding-left: 28px !important; }
          .q-row .q-name { white-space: normal !important; }
          .q-row .q-actions { flex-direction: row !important; width: 100%; gap: 8px !important; padding-left: 76px; }
          .q-row .q-actions button { flex: 1; min-height: 40px; font-size: 13px !important; }
          .q-row .q-undo { min-height: 40px; }
        }
      ` }} />
      {/* ── Scoreboard ──────────────────────────────────────── */}
      <div style={{
        display: 'grid', gap: 12, marginBottom: 24,
        gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
      }}>
        <div style={{ background: 'var(--ox)', borderRadius: 14, padding: 20, color: '#fff' }}>
          <p style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em', opacity: .7 }}>Captured YTD</p>
          <p className="fr" style={{ fontSize: 34, lineHeight: 1.1, marginTop: 4 }}>{fmt(capturedYtd)}</p>
          <p style={{ fontSize: 12, opacity: .65, marginTop: 4 }}>of {fmt(totalAnnual)} · {pct}%</p>
        </div>
        <div style={{ background: '#fff', borderRadius: 14, padding: 20, border: '1px solid var(--sand)' }}>
          <p style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--bark)' }}>At stake now</p>
          <p className="fr" style={{ fontSize: 34, lineHeight: 1.1, marginTop: 4, color: 'var(--ink)' }}>{fmt(atStake)}</p>
          <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 4 }}>
            {critical.length > 0
              ? `${critical.length} credit${critical.length !== 1 ? 's' : ''} expiring within 7 days`
              : 'nothing critical this week'}
          </p>
        </div>
        {[{ label: 'Katie', s: katie }, { label: 'Stephen', s: stephen }].filter(() => katie.total > 0 && stephen.total > 0).map(({ label, s }) => (
          <div key={label} style={{ background: '#fff', borderRadius: 14, padding: 20, border: '1px solid var(--sand)' }}>
            <p style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--bark)' }}>{label}</p>
            <p className="fr" style={{ fontSize: 34, lineHeight: 1.1, marginTop: 4 }}>{s.pct}%</p>
            <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 4 }}>{fmt(s.used)} of {fmt(s.total)}</p>
            <div style={{ height: 4, background: 'var(--sand)', borderRadius: 999, marginTop: 8, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${s.pct}%`, background: s.pct >= 100 ? '#22c55e' : 'var(--terra)', borderRadius: 999 }} />
            </div>
          </div>
        ))}
      </div>

      {/* ── Trips: protection, deadlines, price drops ─────── */}
      {trips.filter(t => t.stage !== 'past').length > 0 && (
        <>
          <h2 className="fr" style={{ fontSize: 20, marginBottom: 4 }}>Trips</h2>
          <p style={{ fontSize: 13, color: 'var(--bark)', marginBottom: 16 }}>
            Free-cancel deadlines, fees the credits won&apos;t cover, price drops and post-trip checks.
          </p>
          <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--sand)', overflow: 'hidden', marginBottom: 32 }}>
            {trips.filter(t => t.stage !== 'past').map((t, i) => {
              const st = STAGE_LABEL[t.stage]
              const ci = t.check_in ? new Date(t.check_in + 'T12:00:00') : null
              const cancel = t.cancel_deadline ? new Date(t.cancel_deadline) : null
              const parts: string[] = []
              if (ci) parts.push(dateFmt(ci))
              if (t.refundable === false) parts.push('nonrefundable')
              else if (cancel && cancel > today) parts.push(`free cancel until ${cancel.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}`)
              else if (t.refundable == null && !cancel) parts.push('cancel terms not recorded')
              if (t.uncovered_fees_cents) parts.push(`${fmtAmount(t.uncovered_fees_cents)} not covered${t.uncovered_fees_detail ? ' (' + t.uncovered_fees_detail + ')' : ''}`)
              if (t.claim_deadline) parts.push(`claim by ${dateFmt(new Date(t.claim_deadline + 'T12:00:00'))}`)
              const drop = t.price_drop_cents && t.price_drop_cents >= 2500 ? t.price_drop_cents : 0
              return (
                <div key={t.id} style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
                  borderTop: i === 0 ? 'none' : '1px solid var(--sand)',
                }}>
                  <span style={{
                    fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
                    background: drop ? '#dcfce7' : st.bg, color: drop ? '#166534' : st.fg,
                    flexShrink: 0, minWidth: 64, textAlign: 'center',
                  }}>
                    {drop ? `Dropped ${fmt(drop)}` : st.text}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {t.hotel_name ?? t.booking_type}{t.city ? ` · ${t.city}` : ''}
                    </p>
                    <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 1 }}>{parts.join(' · ')}</p>
                  </div>
                  {t.total_cents != null && (
                    <span style={{ fontSize: 14, fontWeight: 600, flexShrink: 0 }}>{fmtAmount(t.total_cents)}</span>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* ── Action queue ────────────────────────────────────── */}
      <h2 className="fr" style={{ fontSize: 20, marginBottom: 4 }}>Use it or lose it</h2>
      <p style={{ fontSize: 13, color: 'var(--bark)', marginBottom: 16 }}>
        Unused credits this period, ranked by deadline. Tap to mark used.
      </p>

      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--sand)', overflow: 'hidden', marginBottom: 32 }}>
        {queue.length === 0 && (
          <p style={{ padding: 20, fontSize: 13, color: 'var(--bark)' }}>
            Everything is used up this period. Nothing to do. 🎉
          </p>
        )}
        {groupedQueue.map(({ name, items }, i) => {
          if (items.length === 1) {
            return <ItemRow key={items[0].credit.id} {...items[0]} />
          }
          // Multi-instance group: collapsed "Name x N" row, expands to a dropdown
          const soonest = items[0] // items are already deadline-sorted within queue
          const st = URGENCY_STYLE[soonest.urg]
          const open = expandedGroups.has(name)
          return (
            <div key={name}>
              <div
                onClick={() => toggleGroup(name)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '12px 16px', cursor: 'pointer',
                  borderTop: i === 0 ? 'none' : '1px solid var(--sand)',
                  background: open ? '#fdf8f2' : '#fff',
                }}
              >
                <span style={{
                  fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
                  background: st.bg, color: st.fg, flexShrink: 0, minWidth: 64, textAlign: 'center',
                }}>
                  {soonest.days === 0 ? 'Today!' : `${soonest.days}${st.label}`}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p className="q-name" style={{
                    fontSize: 14, fontWeight: 500, color: 'var(--ink)',
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  }}>
                    {name} <span style={{ color: 'var(--bark)', fontWeight: 400 }}>x {items.length}</span>
                  </p>
                  <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 1 }}>
                    {items.length} unused · tap to {open ? 'collapse' : 'expand'}
                  </p>
                </div>
                <span style={{ fontSize: 14, fontWeight: 600, flexShrink: 0 }}>
                  {fmtAmount(items.reduce((s, it) => s + (it.credit.remaining_cents > 0 ? it.credit.remaining_cents : it.credit.amount_cents), 0))}
                </span>
                <span style={{ color: 'var(--bark)', flexShrink: 0, transform: open ? 'rotate(180deg)' : '', transition: 'transform .15s' }}>▾</span>
              </div>
              {open && items.map(item => <ItemRow key={item.credit.id} {...item} nested />)}
            </div>
          )
        })}
      </div>

      {/* ── Left to use, per card ───────────────────────────── */}
      <h2 className="fr" style={{ fontSize: 20, marginBottom: 4 }}>Left to use</h2>
      <p style={{ fontSize: 13, color: 'var(--bark)', marginBottom: 16 }}>
        Credit value still on each card this year.
      </p>
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--sand)', overflow: 'hidden' }}>
        {cardLeft.map(({ card, used, total, left }, i) => (
          <div key={card.id} style={{
            display: 'grid', gridTemplateColumns: '1fr auto', columnGap: 12, rowGap: 6,
            padding: '12px 16px', fontSize: 13, borderTop: i === 0 ? 'none' : '1px solid var(--sand)',
            alignItems: 'center',
          }}>
            <span style={{ minWidth: 0, overflowWrap: 'anywhere', fontWeight: 500 }}>
              {cardLabel(card)}
              <span style={{ color: 'var(--bark)', fontSize: 11, fontWeight: 400 }}>
                {' '}· {card.owner === 'katie' ? 'Katie' : 'Stephen'}
              </span>
            </span>
            <span style={{ textAlign: 'right', fontWeight: 700, color: left > 0 ? 'var(--ink)' : '#166534' }}>
              {left > 0 ? `${fmt(left)} left` : '✓ All used'}
            </span>
            <div style={{ gridColumn: '1 / -1', height: 4, borderRadius: 2, background: 'var(--sand)', overflow: 'hidden' }}>
              <div style={{ width: `${Math.min(100, Math.round(used / total * 100))}%`, height: '100%', background: 'var(--terra)' }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
