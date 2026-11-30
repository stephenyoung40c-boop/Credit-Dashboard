/**
 * Expiring-credit alerts: which unused, hand-marked credits reset in exactly
 * ALERT_DAYS days, so each credit alerts once per period.
 */
import { db } from '@/lib/supabase'
import { computePeriodKey, computeCardmemberPeriodKey, PeriodType } from '@/lib/period-key'
import { periodEnd, daysLeft } from '@/lib/deadlines'
import { HIDDEN_ON_TODAY } from '@/lib/today-hidden'

export const ALERT_DAYS = 7

export type Expiring = { owner: string; name: string; cents: number }

export async function expiringCredits(today: Date): Promise<Expiring[]> {
  const [{ data: cards }, { data: credits }, { data: usage }] = await Promise.all([
    db.from('cards').select('id, owner, anniversary_month, anniversary_day').eq('active', true),
    db.from('credits').select('*').eq('active', true),
    db.from('usage_log').select('credit_id, period_key, amount_used_cents'),
  ])
  const cardMap = new Map((cards ?? []).map(c => [c.id, c]))
  const used = new Map<string, number>()
  for (const u of usage ?? []) used.set(`${u.credit_id}::${u.period_key}`, u.amount_used_cents)

  const out: Expiring[] = []
  for (const c of credits ?? []) {
    if (c.autopilot || HIDDEN_ON_TODAY.has(c.name)) continue
    if (c.single_instance && !c.is_primary_instance) continue
    const card = cardMap.get(c.card_id)
    if (!card) continue
    const pType = c.period_type as PeriodType
    const pk = pType === 'cardmember_year'
      ? (card.anniversary_month && card.anniversary_day
          ? computeCardmemberPeriodKey(card.anniversary_month, card.anniversary_day, today)
          : `cmy-${today.getFullYear()}`)
      : computePeriodKey(pType, today)
    const left = c.amount_cents - (used.get(`${c.id}::${pk}`) ?? 0)
    if (left <= 0) continue
    const end = periodEnd(pType, today, {
      anniversaryMonth: card.anniversary_month,
      anniversaryDay: card.anniversary_day,
      endsPermanently: c.ends_permanently,
    })
    if (!end || daysLeft(end, today) !== ALERT_DAYS) continue
    out.push({ owner: card.owner, name: c.name, cents: left })
  }
  return out
}

/** One short notification for a subscriber who follows `owner` ('all' = both). */
export function alertText(items: Expiring[], owner: string): { title: string; body: string } | null {
  const mine = owner === 'all' ? items : items.filter(i => i.owner === owner)
  if (mine.length === 0) return null
  const total = mine.reduce((s, i) => s + i.cents, 0)
  const names = mine.slice(0, 3).map(i => i.name.replace(/\s*\(.*?\)\s*/g, ' ').trim())
  const more = mine.length > 3 ? ` +${mine.length - 3} more` : ''
  return {
    title: `$${Math.round(total / 100)} in credits reset in ${ALERT_DAYS} days`,
    body: names.join(', ') + more,
  }
}
