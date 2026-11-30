// One place that decides how a card is named on screen: name plus its stored digits.
// Digits are shown in full as stored (Amex cards store 5), never cut.
export function cardDigits(card: { display_name?: string | null; last4?: string | null } | null | undefined): string {
  if (!card?.last4) return ''
  return card.display_name?.includes(card.last4) ? '' : card.last4
}

export function cardLabel(card: { display_name?: string | null; last4?: string | null } | null | undefined): string {
  if (!card) return '—'
  const d = cardDigits(card)
  return `${card.display_name ?? ''}${d ? ' ···' + d : ''}`
}
