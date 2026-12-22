/**
 * Today's date in Central time, as midday UTC.
 *
 * Vercel runs on UTC, so a plain `new Date()` is already "tomorrow" after 6 or 7 PM
 * Central. On the last evening of a month or year that logged credits against the next
 * period. Midday UTC keeps the same calendar date in Texas, South Carolina and Poland.
 */
export function centralToday(now: Date = new Date()): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
  return new Date(`${ymd}T12:00:00Z`)
}
