'use client'

/**
 * DashboardClient — the entire dashboard UI as a single client component.
 *
 * Design tokens match credit-dashboard.html exactly:
 *   canvas #f5f5f7 · ink #14171c · ox (navy) #162e51 · sand (lines) #dfe2e8 · bark (soft text) #5b6270
 *   system serif (fr class) + system sans
 *
 * Tab structure: Credits | Certs | Trips | Notes
 */

import { useState, useCallback, useEffect, useMemo } from 'react'
import { cardLabel } from '@/lib/card-label'
import { useRouter } from 'next/navigation'
import type { Card, Certificate, CertRedemption, CertBalanceTransaction, HotelWeekend, HotelBooking, HotelLibrary, PointsAccount, PointTransaction } from '@/types/db'
import type { EnrichedCredit } from '@/types/enriched'
import TodayPage from '@/components/TodayPage'
import type { TripProtection } from '@/components/TodayPage'
import PointsPage from '@/components/PointsPage'
import BalanceCertRow from '@/components/BalanceCertRow'
import HotelTrackerPage from '@/components/HotelTrackerPage'
import PartialUseEditor from '@/components/PartialUseEditor'
import BenefitsGuidePage, { howToUse } from '@/components/BenefitsGuidePage'
import AlertsToggle from '@/components/AlertsToggle'
import SwipePage from '@/components/SwipePage'
import type { SwipeData, TripHold } from '@/components/SwipePage'
import HotelBurnPanel from '@/components/HotelBurnPanel'
import TripFinderPage from '@/components/TripFinderPage'

interface Props {
  cards:              Card[]
  credits:            EnrichedCredit[]
  certificates:       Certificate[]
  certRedemptions:    CertRedemption[]
  certBalanceTransactions: CertBalanceTransaction[]
  hotelWeekends:      HotelWeekend[]
  hotelBookings:      HotelBooking[]
  hotelLibrary:       HotelLibrary[]
  tripProtection:     TripProtection[]
  pointsAccounts:     PointsAccount[]
  pointTransactions:  PointTransaction[]
  today:              string
  lastSync?:          string | null
  swipeData:          SwipeData | null
  tripHolds:          TripHold[]
}

type TabId = 'today' | 'credits' | 'swipe' | 'points' | 'certs' | 'hotels' | 'finder' | 'guide'
const TAB_IDS: TabId[] = ['today', 'credits', 'swipe', 'points', 'certs', 'hotels', 'finder', 'guide']

// ── Helpers ────────────────────────────────────────────────────

const fmt = (cents: number) =>
  '$' + Math.round(cents / 100).toLocaleString()

// Shows cents when amount is non-integer dollars (e.g. $12.95, not $13)
const fmtAmount = (cents: number) => {
  const d = cents / 100
  return d % 1 === 0 ? '$' + d.toLocaleString() : '$' + d.toFixed(2)
}

const periodLabel = (pt: string) => ({
  monthly: '/mo', quarterly: '/qtr', semiannual: '/half',
  annual: '/yr', cardmember_year: '/yr', ended: ''
}[pt] ?? '')

// ── Nav item ───────────────────────────────────────────────────

function NavItem({ label, icon, active, onClick }: {
  label: string; icon: string; active: boolean; onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '10px 12px', borderRadius: 10,
        background: active ? 'var(--ox)' : 'transparent',
        color: active ? '#fff' : 'var(--bark)',
        border: 'none', cursor: 'pointer', fontSize: 14,
        fontWeight: 500, width: '100%', textAlign: 'left',
        transition: 'background .15s, color .15s',
      }}
    >
      <span style={{ fontSize: 16 }}>{icon}</span>
      {label}
    </button>
  )
}

// ── Credit row ─────────────────────────────────────────────────

function CreditRow({ credit, how, onToggle, onSetUsed }: {
  credit: EnrichedCredit
  how?: string | null
  onToggle: (id: string, used: boolean) => void
  onSetUsed: (id: string, usedCents: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const used    = credit.is_used
  const partial = !used && credit.used_cents > 0
  const pl      = periodLabel(credit.period_type)
  const ap      = credit.autopilot

  const pill = {
    fontSize: 11, color: 'var(--bark)', padding: '3px 8px', borderRadius: 999,
    border: '1px solid var(--sand)', whiteSpace: 'nowrap' as const,
  }

  return (
    <div style={{
      borderTop: '1px solid var(--sand)',
      background: used ? 'rgba(22,101,52,.04)' : partial ? 'rgba(180,83,9,.04)' : '#fff',
      transition: 'background .1s',
    }}>
      <div
        onClick={ap ? undefined : () => onToggle(credit.id, !used)}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          padding: '14px 20px', cursor: ap ? 'default' : 'pointer',
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{
            fontSize: 14, fontWeight: 500,
            color: used ? 'var(--bark)' : 'var(--ink)',
            textDecoration: used ? 'line-through' : 'none',
          }}>
            {credit.name}
          </p>
          <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 2 }}>
            {fmtAmount(credit.amount_cents)}{pl}{ap ? ' · autopilot' : ''}
            {partial && (
              <span style={{ color: '#b45309', fontWeight: 600 }}>
                {' '}· {fmtAmount(credit.used_cents)} used · {fmtAmount(credit.remaining_cents)} left
              </span>
            )}
          </p>
        </div>
        <div style={{ flexShrink: 0, textAlign: 'right', display: 'flex', alignItems: 'center', gap: 6 }}>
          {ap ? (
            used ? (
              <span style={{
                fontSize: 11, fontWeight: 700, background: '#e0f2fe', color: '#0369a1',
                padding: '3px 8px', borderRadius: 999,
              }}>⚡ Auto · ✓ Used</span>
            ) : (
              <span style={{
                fontSize: 11, fontWeight: 600, background: '#fef3c7', color: '#92400e',
                padding: '3px 8px', borderRadius: 999,
              }}>⚡ Paused</span>
            )
          ) : used ? (
            <span style={{
              fontSize: 11, fontWeight: 700, background: '#dcfce7', color: '#166534',
              padding: '3px 8px', borderRadius: 999,
            }}>✓ Used</span>
          ) : (
            <>
              <span
                className="cc-pill"
                onClick={e => { e.stopPropagation(); setEditing(v => !v) }}
                style={partial
                  ? { ...pill, fontWeight: 700, background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }
                  : pill}
              >{partial ? '◐ Some used · edit' : 'Some used'}</span>
              <span className="cc-pill" style={pill}>Mark used</span>
            </>
          )}
        </div>
      </div>
      {how && !used && (
        <p style={{ fontSize: 12, color: 'var(--bark)', lineHeight: 1.45, padding: '0 20px 12px', marginTop: -6 }}>
          {how}
        </p>
      )}
      {editing && !ap && !used && (
        <PartialUseEditor
          amountCents={credit.amount_cents}
          usedCents={credit.used_cents}
          onSave={cents => { setEditing(false); onSetUsed(credit.id, cents) }}
          onCancel={() => setEditing(false)}
        />
      )}
    </div>
  )
}

// ── Card accordion ─────────────────────────────────────────────

function CardAccordion({ card, credits, onToggle, onSetUsed }: {
  card: Card
  credits: EnrichedCredit[]
  onToggle: (id: string, used: boolean) => void
  onSetUsed: (id: string, usedCents: number) => void
}) {
  const [open, setOpen] = useState(false)

  // Count only primary-instance credits for totals (e.g. exclude Stephen's Walmart+ non-primary row)
  const countedCredits = credits.filter(c => !c.single_instance || c.is_primary_instance)
  const totalAnnual = countedCredits.reduce((s, c) => s + c.annual_value, 0)
  const usedYtd     = countedCredits.reduce((s, c) => s + c.ytd_used_cents, 0)
  const pct = totalAnnual > 0 ? Math.round(usedYtd / totalAnnual * 100) : 0

  const netBadge: Record<string, string> = {
    amex: '#2C2C2C', chase: '#1A2B4A', citi: '#003087',
    ihg: '#006A4E', hilton: '#005B8E', marriott: '#8B0000', southwest: '#304CB2',
  }
  const badgeBg = netBadge[card.network] ?? '#555'

  return (
    <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--sand)', overflow: 'hidden', marginBottom: 12 }}>
      {/* Header */}
      <div
        className="cc-acc-head"
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '16px 20px', cursor: 'pointer',
        }}
      >
        <span className="cc-net" style={{
          fontSize: 11, fontWeight: 600, padding: '4px 10px',
          borderRadius: 999, background: badgeBg, color: '#E8DDD0', flexShrink: 0,
        }}>
          {card.network.toUpperCase()}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="cc-acc-name" style={{ fontSize: 14, fontWeight: 500, overflowWrap: 'anywhere' }}>
            {cardLabel(card)}
          </p>
          <p style={{ fontSize: 12, color: 'var(--bark)' }}>
            {card.owner === 'katie' ? 'Katie' : 'Stephen'}{card.fee_waived ? ' · fee waived' : ''}
          </p>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 500 }}>{fmt(usedYtd)} used</p>
          <p style={{ fontSize: 12, color: 'var(--bark)' }}>{fmt(totalAnnual)} total</p>
        </div>
        <span style={{ color: 'var(--bark)', transform: open ? 'rotate(180deg)' : '', transition: 'transform .2s' }}>▾</span>
      </div>

      {/* Progress bar */}
      <div style={{ height: 5, background: 'var(--sand)', margin: '0 20px 4px', borderRadius: 999, overflow: 'hidden' }}>
        <div style={{
          height: '100%', width: `${pct}%`,
          background: pct === 100 ? '#22c55e' : 'var(--terra)',
          borderRadius: 999, transition: 'width .3s',
        }} />
      </div>

      {/* Credits */}
      {open && (
        <div>
          {credits.length === 0 ? (
            <p style={{ padding: '16px 20px', fontSize: 13, color: 'var(--bark)' }}>No credits configured.</p>
          ) : (
            credits.map(c => <CreditRow key={c.id} credit={c} how={howToUse(card, c.name)} onToggle={onToggle} onSetUsed={onSetUsed} />)
          )}
        </div>
      )}
    </div>
  )
}

// ── Q2 reset banner ────────────────────────────────────────────

function Q2ResetBanner({ today }: { today: string }) {
  const d    = new Date(today)
  const month = d.getMonth() + 1 // 1-based
  const day   = d.getDate()

  // Show banner Apr 1 – Jun 30 (Q2 is resetting Jul 1)
  if (month < 4 || month > 6) return null

  const daysLeft = Math.ceil(
    (new Date(d.getFullYear(), 6, 1).getTime() - d.getTime()) / 86400000
  )

  return (
    <div style={{
      background: '#fffbeb', border: '1px solid #f59e0b',
      borderRadius: 10, padding: '12px 16px', marginBottom: 20,
      display: 'flex', alignItems: 'center', gap: 10,
    }}>
      <span style={{ fontSize: 16 }}>⏳</span>
      <div>
        <p style={{ fontSize: 13, fontWeight: 600, color: '#92400e' }}>
          Q2 credits resetting Jul 1 — {daysLeft} day{daysLeft !== 1 ? 's' : ''} left
        </p>
        <p style={{ fontSize: 12, color: '#b45309', marginTop: 2 }}>
          Use quarterly credits (Resy, OpenTable, Lululemon, Hilton Incidentals) before they reset.
        </p>
      </div>
    </div>
  )
}

// ── Credits page ───────────────────────────────────────────────

function CreditsPage({ cards, credits, onToggle, onSetUsed, today }: {
  cards: Card[]
  credits: EnrichedCredit[]
  onToggle: (id: string, used: boolean) => void
  onSetUsed: (id: string, usedCents: number) => void
  today: string
}) {
  // All credits are displayed — non-primary single-instance rows show in the card but are excluded from totals
  const creditsByCard = new Map<string, EnrichedCredit[]>()
  for (const c of credits) {
    const list = creditsByCard.get(c.card_id) ?? []
    list.push(c)
    creditsByCard.set(c.card_id, list)
  }

  // Top-level totals count only primary-instance credits (e.g. only one Walmart+ across both Plats)
  const countedCredits = credits.filter(c => !c.single_instance || c.is_primary_instance)
  const totalAnnual = countedCredits.reduce((s, c) => s + c.annual_value, 0)
  const usedYtd     = countedCredits.reduce((s, c) => s + c.ytd_used_cents, 0)

  return (
    <div>
      <Q2ResetBanner today={today} />

      {/* YTD bar */}
      <div style={{
        background: 'var(--ox)', borderRadius: 14, padding: 24,
        color: '#fff', marginBottom: 32,
      }}>
        <p style={{ fontSize: 11, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '.1em', opacity: .7 }}>
          Used this period
        </p>
        <p className="fr cc-hero-num" style={{ fontSize: 48, lineHeight: 1, marginTop: 4 }}>
          {fmt(usedYtd)}
        </p>
        <p style={{ fontSize: 14, opacity: .6, marginTop: 4 }}>
          of {fmt(totalAnnual)} annual value · {Math.round(usedYtd / totalAnnual * 100) || 0}% captured
        </p>
      </div>

      {/* Katie */}
      {cards.some(c => c.owner === 'katie') && <h2 className="fr" style={{ fontSize: 20, marginBottom: 16 }}>Katie</h2>}
      {cards.filter(c => c.owner === 'katie').map(card => (
        <CardAccordion
          key={card.id}
          card={card}
          credits={creditsByCard.get(card.id) ?? []}
          onToggle={onToggle}
          onSetUsed={onSetUsed}
        />
      ))}

      {/* Stephen */}
      {cards.some(c => c.owner === 'stephen') && <h2 className="fr" style={{ fontSize: 20, margin: cards.some(c => c.owner === 'katie') ? '24px 0 16px' : '0 0 16px' }}>Stephen</h2>}
      {cards.filter(c => c.owner === 'stephen').map(card => (
        <CardAccordion
          key={card.id}
          card={card}
          credits={creditsByCard.get(card.id) ?? []}
          onToggle={onToggle}
          onSetUsed={onSetUsed}
        />
      ))}
    </div>
  )
}

// ── Certs page ────────────────────────────────────────────────

function CertsPage({ certificates, cards, certRedemptions: initRedemptions, certBalanceTransactions, today: todayStr, onCertUpdated, onTransactionAdded, onTransactionRemoved }: {
  certificates:    Certificate[]
  cards:           Card[]
  certRedemptions: CertRedemption[]
  certBalanceTransactions: CertBalanceTransaction[]
  today:           string
  onCertUpdated: (cert: Certificate) => void
  onTransactionAdded: (tx: CertBalanceTransaction) => void
  onTransactionRemoved: (txId: string) => void
}) {
  const [redemptions, setRedemptions] = useState(initRedemptions)
  const cardMap = new Map(cards.map(c => [c.id, c]))
  const today   = new Date(todayStr)

  const txsByCert = new Map<string, CertBalanceTransaction[]>()
  for (const tx of certBalanceTransactions) {
    const list = txsByCert.get(tx.certificate_id) ?? []
    list.push(tx)
    txsByCert.set(tx.certificate_id, list)
  }
  for (const list of txsByCert.values()) {
    list.sort((a, b) => b.occurred_on.localeCompare(a.occurred_on))
  }

  const dateFmt = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

  async function handleRedeem(certId: string, year: number, currentlyRedeemed: boolean) {
    // Optimistic update — no page refresh needed
    setRedemptions(prev =>
      currentlyRedeemed
        ? prev.filter(r => !(r.certificate_id === certId && r.year === year))
        : [...prev, { id: 'opt', certificate_id: certId, year, redeemed_at: new Date().toISOString() }]
    )
    try {
      await fetch(`/api/certs/${certId}/${currentlyRedeemed ? 'unredeem' : 'redeem'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year }),
      })
    } catch {
      setRedemptions(initRedemptions) // revert
    }
  }

  const isAdmirals = (c: Certificate) => c.name.startsWith('Admirals Club Pass')
  const admirals  = certificates
    .filter(isAdmirals)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const passYear  = today.getFullYear()
  const recurring = certificates.filter(c => c.cert_type === 'recurring' && !isAdmirals(c))
  const onetime   = certificates.filter(c => c.cert_type !== 'recurring'
    && c.status !== 'redeemed' && c.status !== 'expired')

  return (
    <div>
      <h2 className="fr" style={{ fontSize: 20, marginBottom: 16 }}>Certificates</h2>

      {/* ── Admirals Club passes: one ticket per pass, one panel per person ── */}
      {(['stephen', 'katie'] as const).map(owner => {
        const passes = admirals.filter(c => cardMap.get(c.card_id)?.owner === owner)
        if (passes.length === 0) return null
        const usedCount = passes.filter(c =>
          redemptions.some(r => r.certificate_id === c.id && r.year === passYear)).length
        return (
          <div key={owner} style={{
            background: '#fff', border: '1px solid var(--sand)', borderRadius: 12, marginBottom: 16,
          }}>
            <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--sand)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p style={{ fontSize: 14, fontWeight: 600 }}>
                  {owner === 'stephen' ? "Stephen's" : "Katie's"} Admirals Club Passes
                </p>
                <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 2 }}>
                  Citi Strata Elite · resets Jan 1 · tap a ticket to mark it used
                </p>
              </div>
              <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--bark)' }}>
                {passes.length - usedCount} of {passes.length} left
              </p>
            </div>
            <div style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
              {passes.map((cert, i) => {
                const used = redemptions.some(r => r.certificate_id === cert.id && r.year === passYear)
                const notch: React.CSSProperties = {
                  position: 'absolute', width: 14, height: 14, borderRadius: '50%',
                  background: '#fff', border: '1px solid var(--sand)',
                }
                return (
                  <button key={cert.id} type="button"
                    onClick={() => handleRedeem(cert.id, passYear, used)}
                    aria-pressed={used}
                    style={{
                      position: 'relative', display: 'flex', alignItems: 'stretch', textAlign: 'left',
                      padding: 0, cursor: 'pointer', borderRadius: 10, overflow: 'hidden',
                      border: '1px solid var(--sand)',
                      background: used ? '#f3f4f6' : 'linear-gradient(135deg,#eff6ff,#dbeafe)',
                      opacity: used ? .6 : 1, color: 'inherit', font: 'inherit',
                    }}>
                    {/* stub */}
                    <div style={{
                      width: 64, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      borderRight: '2px dashed var(--sand)', padding: '12px 4px',
                      background: used ? '#e5e7eb' : '#1e40af', color: used ? '#6b7280' : '#fff',
                    }}>
                      <span style={{ fontSize: 9, letterSpacing: 1.5, fontWeight: 600 }}>PASS</span>
                      <span style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1 }}>{i + 1}</span>
                      <span style={{ fontSize: 9, letterSpacing: 1 }}>OF {passes.length}</span>
                    </div>
                    {/* body */}
                    <div style={{ flex: 1, padding: '12px 14px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2 }}>
                      <span style={{ fontSize: 10, letterSpacing: 1.5, fontWeight: 600, color: used ? '#6b7280' : '#1e40af' }}>
                        ADMIRALS CLUB · {passYear}
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 600, textDecoration: used ? 'line-through' : 'none' }}>
                        Lounge Pass
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--bark)' }}>
                        {used ? 'Used' : 'Available · tap to use'}
                      </span>
                    </div>
                    {used && (
                      <span style={{
                        position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%) rotate(-12deg)',
                        border: '2px solid #b91c1c', color: '#b91c1c', borderRadius: 4,
                        padding: '2px 8px', fontSize: 13, fontWeight: 700, letterSpacing: 2,
                      }}>USED</span>
                    )}
                    {/* perforation notches */}
                    <span style={{ ...notch, left: 57, top: -8 }} />
                    <span style={{ ...notch, left: 57, bottom: -8 }} />
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}

      {/* ── Recurring annual certs ── */}
      {recurring.map(cert => {
        const card = cardMap.get(cert.card_id)
        const redeemedYears = new Set(
          redemptions.filter(r => r.certificate_id === cert.id).map(r => r.year)
        )

        // Guard: skip certs without anniversary dates
        if (!cert.anniversary_month || !cert.anniversary_day) return null

        // At most 1 instance: current active cert OR upcoming if redeemed and next ≤30 days out
        const annMonth0       = cert.anniversary_month - 1   // JS months are 0-indexed
        const annDay          = cert.anniversary_day
        const thisYearAnn     = new Date(today.getFullYear(), annMonth0, annDay)
        const issueYear       = thisYearAnn <= today ? today.getFullYear() : today.getFullYear() - 1
        const currentIssue    = new Date(issueYear,     annMonth0, annDay)
        const currentExpiry   = new Date(issueYear + 1, annMonth0, annDay)
        const currentRedeemed = redeemedYears.has(issueYear)

        type Inst = { year: number; issue: Date; expiry: Date; status: 'active' | 'upcoming' }
        const instances: Inst[] = []

        if (!currentRedeemed) {
          instances.push({ year: issueYear, issue: currentIssue, expiry: currentExpiry, status: 'active' })
        } else {
          const nextIssue = new Date(issueYear + 1, annMonth0, annDay)
          const daysUntil = Math.ceil((nextIssue.getTime() - today.getTime()) / 86400000)
          if (daysUntil > 0 && daysUntil <= 30) {
            instances.push({
              year: issueYear + 1, issue: nextIssue,
              expiry: new Date(issueYear + 2, annMonth0, annDay),
              status: 'upcoming',
            })
          }
        }

        return (
          <div key={cert.id} style={{
            background: '#fff', border: '1px solid var(--sand)', borderRadius: 12, marginBottom: 16,
          }}>
            {/* Card header */}
            <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--sand)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p style={{ fontSize: 14, fontWeight: 600 }}>{cert.name}</p>
                <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 2 }}>{cardLabel(card)}</p>
              </div>
              {cert.value_low_cents && (
                <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--bark)' }}>
                  {fmt(cert.value_low_cents)}
                  {cert.value_high_cents && cert.value_high_cents !== cert.value_low_cents
                    ? `–${fmt(cert.value_high_cents)}` : ''} value
                </p>
              )}
            </div>

            {/* Single instance row */}
            {instances.length === 0 ? (
              <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--sand)' }}>
                <p style={{ fontSize: 13, color: 'var(--bark)', opacity: .5 }}>
                  Redeemed — next cert issues {dateFmt(new Date(issueYear + 1, annMonth0, annDay))}
                </p>
              </div>
            ) : instances.map(inst => {
              const daysUntil = Math.ceil((inst.issue.getTime() - today.getTime()) / 86400000)
              return (
                <div key={inst.year}
                  onClick={() => { if (inst.status === 'active') handleRedeem(cert.id, inst.year, false) }}
                  style={{
                    padding: '12px 20px', borderBottom: '1px solid var(--sand)',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    cursor: inst.status === 'active' ? 'pointer' : 'default',
                  }}
                >
                  <p style={{ fontSize: 13, color: 'var(--bark)' }}>
                    {inst.status === 'upcoming'
                      ? `Issues ${dateFmt(inst.issue)} · ${daysUntil} day${daysUntil !== 1 ? 's' : ''}`
                      : `Issued ${dateFmt(inst.issue)}`}
                  </p>
                  {inst.status === 'active' && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                      <p style={{ fontSize: 11, color: '#b45309', fontWeight: 500 }}>
                        Expires {dateFmt(inst.expiry)}
                      </p>
                      <span style={{ fontSize: 11, color: 'var(--bark)', padding: '3px 8px', borderRadius: 999, border: '1px solid var(--sand)', whiteSpace: 'nowrap' }}>
                        Mark used
                      </span>
                    </div>
                  )}
                  {inst.status === 'upcoming' && (
                    <span style={{ fontSize: 11, fontWeight: 600, color: '#1e40af', padding: '3px 8px', borderRadius: 999, background: '#eff6ff' }}>
                      Upcoming
                    </span>
                  )}
                </div>
              )
            })}

            {cert.notes && (
              <p style={{ padding: '10px 20px', fontSize: 12, color: 'var(--bark)' }}>{cert.notes}</p>
            )}
          </div>
        )
      })}

      {/* ── One-time certs ── */}
      {onetime.length > 0 && (
        <>
          <h3 style={{ fontSize: 15, fontWeight: 600, margin: '20px 0 12px' }}>Other Certificates</h3>
          {onetime.map(cert => {
            const card = cardMap.get(cert.card_id)
            const isCommitted = cert.status === 'committed'

            if (cert.is_balance_tracked) {
              return (
                <BalanceCertRow
                  key={cert.id}
                  cert={cert}
                  card={card}
                  txs={txsByCert.get(cert.id) ?? []}
                  onCertUpdated={onCertUpdated}
                  onTransactionAdded={onTransactionAdded}
                  onTransactionRemoved={onTransactionRemoved}
                />
              )
            }

            return (
              <div key={cert.id} style={{
                background: '#fff', border: '1px solid var(--sand)', borderRadius: 12,
                padding: '16px 20px', marginBottom: 10,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <p style={{ fontSize: 14, fontWeight: 600 }}>{cert.name}</p>
                    <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 2 }}>{cardLabel(card)}</p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{
                      fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
                      background: isCommitted ? '#eff6ff' : '#fef9ee',
                      color: isCommitted ? '#1e40af' : '#b45309',
                    }}>
                      {cert.status.charAt(0).toUpperCase() + cert.status.slice(1)}
                    </span>
                    {cert.value_low_cents && (
                      <p style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>
                        {fmt(cert.value_low_cents)}
                        {cert.value_high_cents && cert.value_high_cents !== cert.value_low_cents
                          ? `–${fmt(cert.value_high_cents)}` : ''} value
                      </p>
                    )}
                  </div>
                </div>
                {cert.expires_at && (
                  <p style={{ fontSize: 11, color: 'var(--bark)', marginTop: 8 }}>
                    Expires {new Date(cert.expires_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </p>
                )}
                {cert.notes && <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 4 }}>{cert.notes}</p>}
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}

// ── (Trips / Hotel Library / Notes replaced by HotelTrackerPage.tsx) ──
// ── Main dashboard ─────────────────────────────────────────────

// Line icons for the phone tab bar
const TAB_ICONS: Record<string, string> = {
  today: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  credits: 'M3 6h18v12H3zM3 10h18M7 15h3',
  swipe: 'M4 8h13l-3-3M20 16H7l3 3',
  hotels: 'M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6M7 9.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
}
function TabIcon({ id, fallback }: { id: string; fallback: string }) {
  const d = TAB_ICONS[id]
  if (!d) return <span style={{ fontSize: 20, lineHeight: 1 }}>{fallback}</span>
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"
      strokeWidth={id === 'more' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  )
}

// When the weekly Monarch review last marked credits. Turns red past 8 days.
function SyncLine({ lastSync, today }: { lastSync: string | null; today: string }) {
  // Compare calendar dates in Central time, not elapsed hours
  const cst = (d: string) => Date.parse(new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) + 'T00:00:00Z')
  const days = lastSync ? Math.round((cst(today) - cst(lastSync)) / 86400000) : null
  const late = days === null || days > 8
  const when = lastSync
    ? new Date(lastSync).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' })
    : null
  const ago = days === null ? '' : days <= 0 ? ' (today)' : days === 1 ? ' (1 day ago)' : ` (${days} days ago)`
  return (
    <p style={{ fontSize: 12, color: late ? '#b50909' : 'var(--bark)', margin: '-6px 0 14px' }}>
      {when ? `Monarch last checked ${when}${ago}.` : 'Monarch not checked yet.'}
      {late ? ' Marks may be behind.' : ''}
    </p>
  )
}

export default function DashboardClient({ cards, credits: initialCredits, certificates: initialCertificates, certRedemptions, certBalanceTransactions: initialCertBalanceTx, hotelWeekends, hotelBookings, hotelLibrary, tripProtection, pointsAccounts: initialPointsAccounts, pointTransactions: initialPointTx, today, lastSync, swipeData, tripHolds }: Props) {
  const [tab, setTab] = useState<TabId>('today')
  const [credits, setCredits] = useState(initialCredits)
  const [pointsAccounts, setPointsAccounts] = useState(initialPointsAccounts)
  const [pointTransactions, setPointTransactions] = useState(initialPointTx)
  const [certificates, setCertificates] = useState(initialCertificates)
  const [certBalanceTransactions, setCertBalanceTransactions] = useState(initialCertBalanceTx)
  const [moreOpen, setMoreOpen] = useState(false)
  const [who, setWho] = useState<'all' | 'stephen' | 'katie'>('all')
  useEffect(() => {
    try { const w = localStorage.getItem('who'); if (w === 'stephen' || w === 'katie') setWho(w) } catch {}
  }, [])
  const pickWho = (w: 'all' | 'stephen' | 'katie') => {
    setWho(w)
    try { localStorage.setItem('who', w) } catch {}
  }
  const viewCards = useMemo(() => who === 'all' ? cards : cards.filter(c => c.owner === who), [cards, who])
  const viewCredits = useMemo(() => {
    if (who === 'all') return credits
    const ids = new Set(viewCards.map(c => c.id))
    return credits.filter(c => ids.has(c.card_id))
  }, [credits, viewCards, who])
  const router = useRouter()

  // ── Tab ↔ URL hash: refresh keeps your tab, and /dashboard#finder deep-links ──
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1) as TabId
      if (TAB_IDS.includes(h)) setTab(h)
    }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [])

  // ── Offline: service worker keeps the last dashboard; banner says how old it is ──
  const [offlineSince, setOfflineSince] = useState<string | null>(null)
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }
    const stamp = () => {
      if (navigator.onLine) {
        try { localStorage.setItem('cc-last-load', new Date().toISOString()) } catch {}
        setOfflineSince(null)
      } else {
        let t: string | null = null
        try { t = localStorage.getItem('cc-last-load') } catch {}
        const d = t ? new Date(t) : null
        setOfflineSince(d ? d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'your last visit')
      }
    }
    stamp()
    window.addEventListener('online', stamp)
    window.addEventListener('offline', stamp)
    return () => { window.removeEventListener('online', stamp); window.removeEventListener('offline', stamp) }
  }, [])

  const go = useCallback((t: TabId) => {
    setTab(t)
    setMoreOpen(false)
    try { window.history.replaceState(null, '', `#${t}`) } catch { /* ignore */ }
    window.scrollTo({ top: 0 })
  }, [])

  const signOut = useCallback(async () => {
    await fetch('/api/auth/login', { method: 'DELETE' })
    window.location.href = '/login'
  }, [])

  // ── Points tab: local optimistic updates, no page refresh ────
  const handleAccountUpdated = useCallback((account: PointsAccount) => {
    setPointsAccounts(prev => prev.map(a => a.id === account.id ? account : a))
  }, [])
  const handlePointTxAdded = useCallback((tx: PointTransaction) => {
    setPointTransactions(prev => [tx, ...prev])
  }, [])
  const handlePointTxRemoved = useCallback((txId: string) => {
    setPointTransactions(prev => prev.filter(t => t.id !== txId))
  }, [])

  // ── Certs tab (balance-tracked): local optimistic updates ────
  const handleCertUpdated = useCallback((cert: Certificate) => {
    setCertificates(prev => prev.map(c => c.id === cert.id ? cert : c))
  }, [])
  const handleCertTxAdded = useCallback((tx: CertBalanceTransaction) => {
    setCertBalanceTransactions(prev => [tx, ...prev])
  }, [])
  const handleCertTxRemoved = useCallback((txId: string) => {
    setCertBalanceTransactions(prev => prev.filter(t => t.id !== txId))
  }, [])

  const handleToggle = useCallback(async (id: string, markUsed: boolean) => {
    const credit = credits.find(c => c.id === id)
    const isAutopilot = credit?.autopilot ?? false

    // Optimistic update — row flips instantly
    setCredits(prev => prev.map(c =>
      c.id !== id ? c : {
        ...c,
        is_used:         markUsed,
        used_cents:      markUsed ? c.amount_cents : 0,
        remaining_cents: markUsed ? 0 : c.amount_cents,
      }
    ))

    try {
      const endpoint = isAutopilot
        ? (markUsed ? `/api/credits/${id}/unmark` : `/api/credits/${id}/log`)
        : (markUsed ? `/api/credits/${id}/log`   : `/api/credits/${id}/unmark`)
      const body = (isAutopilot && !markUsed)
        ? JSON.stringify({ amount_cents: 0 })
        : '{}'

      await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
      // Refresh server component so per-card and page-level totals recompute
      router.refresh()
    } catch {
      // Revert optimistic update on failure
      setCredits(prev => prev.map(c =>
        c.id !== id ? c : {
          ...c,
          is_used:         !markUsed,
          used_cents:      !markUsed ? c.amount_cents : 0,
          remaining_cents: !markUsed ? 0 : c.amount_cents,
        }
      ))
    }
  }, [credits, router])

  // "Some used" — set the exact amount used this period (non-autopilot credits).
  // 0 clears the usage row; the full amount is the same as Mark used.
  const handleSetUsed = useCallback(async (id: string, usedCents: number) => {
    const before = credits.find(c => c.id === id)
    if (!before || before.autopilot) return
    const cents = Math.max(0, Math.min(before.amount_cents, Math.round(usedCents)))

    setCredits(prev => prev.map(c =>
      c.id !== id ? c : {
        ...c,
        used_cents:      cents,
        remaining_cents: c.amount_cents - cents,
        is_used:         cents >= c.amount_cents,
        ytd_used_cents:  cents,
      }
    ))

    try {
      const res = cents === 0
        ? await fetch(`/api/credits/${id}/unmark`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
        : await fetch(`/api/credits/${id}/log`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount_cents: cents, exact: true }),
          })
      if (!res.ok) throw new Error('save failed')
    } catch {
      // Revert to the pre-edit state on failure
      setCredits(prev => prev.map(c => c.id !== id ? c : before))
    }
  }, [credits])

  const tabs: { id: TabId; label: string; short: string; icon: string }[] = [
    { id: 'today',   label: 'Today',          short: 'Today',   icon: '🎯' },
    { id: 'credits', label: 'Credits',        short: 'Credits', icon: '💳' },
    { id: 'swipe',   label: 'Best card to swipe', short: 'Swipe', icon: '💸' },
    { id: 'points',  label: 'Points',         short: 'Points',  icon: '⭐' },
    { id: 'certs',   label: 'Certificates',   short: 'Certs',   icon: '🎟' },
    { id: 'hotels',  label: 'Hotel Tracker',  short: 'Hotels',  icon: '🏨' },
    { id: 'finder',  label: 'Trip Finder',    short: 'Trips',   icon: '🔎' },
    { id: 'guide',   label: 'Benefits Guide', short: 'Guide',   icon: '📖' },
  ]
  const tabById = (id: TabId) => tabs.find(t => t.id === id)!
  // Phone bottom bar: four main tabs + More
  const barTabs: TabId[] = ['today', 'credits', 'swipe', 'hotels']
  const moreTabs: TabId[] = ['finder', 'certs', 'points', 'guide']
  const moreActive = moreTabs.includes(tab)

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        @media (max-width: 767px) {
          .cc-sidebar { display: none !important; }
          .cc-topbar, .cc-tabbar { display: flex !important; }
          .cc-page-title { display: none !important; }
          .cc-main-inner { padding: 14px 14px calc(88px + env(safe-area-inset-bottom)) !important; }
          .cc-topbar-spacer { height: calc(env(safe-area-inset-top) + 52px); }
          .cc-pill { padding: 8px 12px !important; font-size: 12px !important; }
          .cc-acc-head { padding: 14px 16px !important; gap: 10px !important; }
          .cc-acc-name { white-space: normal !important; }
          .cc-net { font-size: 9px !important; padding: 3px 7px !important; }
        }
      ` }} />

      {/* Top bar — phone only */}
      <header className="cc-topbar" style={{
        display: 'none', position: 'fixed', top: 0, left: 0, right: 0, zIndex: 40,
        alignItems: 'center', justifyContent: 'space-between',
        padding: 'calc(env(safe-area-inset-top) + 10px) 16px 10px',
        background: 'rgba(255,255,255,.92)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
        borderBottom: '1px solid var(--sand)',
      }}>
        <h1 className="fr" style={{ fontSize: 22, color: 'var(--ink)' }}>{tabById(tab).label}</h1>
        <span style={{ fontSize: 11, color: 'var(--bark)', letterSpacing: '.04em' }}>Katie &amp; Stephen</span>
      </header>

      {/* Bottom tab bar — phone only */}
      <nav className="cc-tabbar" aria-label="Sections" style={{
        display: 'none', position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 40,
        background: 'rgba(255,255,255,.96)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
        borderTop: '1px solid var(--sand)', paddingBottom: 'env(safe-area-inset-bottom)',
      }}>
        {[...barTabs.map(id => ({ id, active: tab === id, onClick: () => go(id), icon: tabById(id).icon, label: tabById(id).short })),
          { id: 'more', active: moreActive || moreOpen, onClick: () => setMoreOpen(o => !o), icon: '⋯', label: moreActive ? tabById(tab).short : 'More' },
        ].map(b => (
          <button key={b.id} onClick={b.onClick} aria-current={b.active ? 'page' : undefined} style={{
            flex: 1, minHeight: 58, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
            background: 'transparent', border: 'none', cursor: 'pointer',
            color: b.active ? 'var(--ox)' : 'var(--bark)', fontSize: 11, fontWeight: b.active ? 700 : 500,
          }}>
            <TabIcon id={b.id} fallback={b.icon} />
            {b.label}
          </button>
        ))}
      </nav>

      {/* More sheet — phone only */}
      {moreOpen && (
        <>
          <div onClick={() => setMoreOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 41 }} />
          <div role="dialog" aria-label="More" style={{
            position: 'fixed', left: 8, right: 8, zIndex: 42,
            bottom: 'calc(66px + env(safe-area-inset-bottom))',
            background: '#fff', borderRadius: 16, border: '1px solid var(--sand)', padding: 8,
            boxShadow: '0 10px 30px rgba(0,0,0,.15)',
          }}>
            {moreTabs.map(id => (
              <NavItem key={id} label={tabById(id).label} icon={tabById(id).icon} active={tab === id} onClick={() => go(id)} />
            ))}
            <div style={{ borderTop: '1px solid var(--sand)', margin: '6px 4px' }} />
            <NavItem label="Sign out" icon="↩" active={false} onClick={signOut} />
          </div>
        </>
      )}

      {/* Sidebar — tablet / desktop */}
      <aside className="cc-sidebar" style={{
        width: 220, minHeight: '100vh', background: '#fff',
        borderRight: '1px solid var(--sand)', display: 'flex',
        flexDirection: 'column', flexShrink: 0,
        position: 'sticky', top: 0, height: '100vh',
      }}>
        <div style={{ padding: 24, borderBottom: '1px solid var(--sand)' }}>
          <h1 className="fr" style={{ fontSize: 22, color: 'var(--ink)' }}>Credit Dashboard</h1>
          <p style={{ fontSize: 12, color: 'var(--bark)', marginTop: 2 }}>Katie &amp; Stephen</p>
        </div>
        <nav style={{ flex: 1, padding: 12 }}>
          {tabs.map(t => (
            <NavItem
              key={t.id}
              label={t.label}
              icon={t.icon}
              active={tab === t.id}
              onClick={() => go(t.id)}
            />
          ))}
        </nav>
        <div style={{ padding: 12, borderTop: '1px solid var(--sand)' }}>
          <button
            onClick={signOut}
            style={{
              width: '100%', padding: '8px 0', borderRadius: 8,
              background: 'transparent', border: '1px solid var(--sand)',
              fontSize: 12, color: 'var(--bark)', cursor: 'pointer',
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Main */}
      <main style={{ flex: 1, minWidth: 0 }}>
        <div className="cc-main-inner" style={{ maxWidth: 900, margin: '0 auto', padding: '32px 24px 48px' }}>
          <div className="cc-page-title" style={{ marginBottom: 32 }}>
            <h1 className="fr" style={{ fontSize: 28 }}>
              {tabById(tab).label}
            </h1>
          </div>
          {/* clears the fixed phone top bar */}
          <div className="cc-topbar-spacer" />
          {offlineSince && (
            <div style={{ background: '#fef3c7', color: '#92400e', fontSize: 13, padding: '8px 12px', borderRadius: 10, marginBottom: 14 }}>
              Offline. Showing data from {offlineSince}.
            </div>
          )}

          {(tab === 'today' || tab === 'credits') && (
            <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
              {(['all', 'stephen', 'katie'] as const).map(w => (
                <button key={w} onClick={() => pickWho(w)} style={{
                  flex: 1, padding: '8px 0', borderRadius: 999, fontSize: 13, cursor: 'pointer',
                  border: '1px solid ' + (who === w ? 'var(--ink)' : 'var(--sand)'),
                  background: who === w ? 'var(--ink)' : '#fff', color: who === w ? '#fff' : 'var(--ink)',
                }}>
                  {w === 'all' ? 'Both' : w === 'stephen' ? 'Stephen' : 'Katie'}
                </button>
              ))}
            </div>
          )}
          {tab === 'today' && <SyncLine lastSync={lastSync ?? null} today={today} />}
          {tab === 'today' && (
            <HotelBurnPanel cards={viewCards} credits={viewCredits} today={today} onPlan={() => go('finder')} />
          )}
          {tab === 'today' && (
            <TodayPage cards={viewCards} credits={viewCredits} trips={tripProtection} onToggle={handleToggle} onSetUsed={handleSetUsed} today={today} />
          )}
          {tab === 'today' && <AlertsToggle who={who} />}
          {tab === 'credits' && (
            <CreditsPage cards={viewCards} credits={viewCredits} onToggle={handleToggle} onSetUsed={handleSetUsed} today={today} />
          )}
          {tab === 'swipe' && <SwipePage cards={cards} credits={credits} pointsAccounts={pointsAccounts} data={swipeData} holds={tripHolds} today={today} />}
          {tab === 'points' && (
            <PointsPage
              pointsAccounts={pointsAccounts}
              pointTransactions={pointTransactions}
              onAccountUpdated={handleAccountUpdated}
              onTransactionAdded={handlePointTxAdded}
              onTransactionRemoved={handlePointTxRemoved}
            />
          )}
          {tab === 'certs' && (
            <CertsPage
              certificates={certificates}
              cards={cards}
              certRedemptions={certRedemptions}
              certBalanceTransactions={certBalanceTransactions}
              today={today}
              onCertUpdated={handleCertUpdated}
              onTransactionAdded={handleCertTxAdded}
              onTransactionRemoved={handleCertTxRemoved}
            />
          )}
          {tab === 'finder' && <TripFinderPage today={today} />}
          {tab === 'guide' && <BenefitsGuidePage cards={cards} />}
          {tab === 'hotels' && (
            <HotelTrackerPage weekends={hotelWeekends} bookings={hotelBookings} cards={cards} credits={credits} />
          )}
        </div>
      </main>
    </div>
  )
}
