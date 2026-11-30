# Monarch auto-mark (runbook for the scheduled sync)

Goal: every card credit that posts in Monarch gets marked used on the dashboard, with no manual tapping.
The app can't reach Monarch, so the weekly Monarch review run (Sundays) does this with the Monarch connector + Supabase
(Supabase project mazzewarqaggymzjbnll). Use posted transactions only (`is_pending: false`); pending ones wait for next week.

## Each run
1. Read the last `through_date` from `monarch_sync_runs` (start the day after; first run: Jan 1).
2. Monarch `GetTransactions`: `transaction_type: Credit`, every account in `monarch_account_map`,
   exclude categories Credit Card Payment and Transfer, from the start date to today. Page until done.
3. Skip any transaction id already in `monarch_credit_sync`.
4. For each credit transaction, find the card via `monarch_account_map`, then the card's active credit whose
   `credit_match_rules` row matches: merchant contains one of `merchant_patterns`, amount within
   `min_cents`/`max_cents`, category equal to `monarch_category` when set. One rule per credit
   (`credits.name ilike credit_name_like`). No match = a refund, ignore it.
5. Period = `credit_period_key(credits.period_type, txn_date)`.
6. Manual credits (`autopilot = false`): add the amount to `usage_log (credit_id, period_key, amount_used_cents, notes)`
   with notes `Monarch <date> <merchant>`. Cap the period total at `credits.amount_cents`.
   Never lower an amount someone logged by hand; if Monarch shows less, log a `flagged` row instead.
   If the same credit name is already hand-logged this period on a different card of the same owner
   (e.g. "Used per Stephen" on ···51002 while Monarch shows the credit on ···21002), don't move or add it:
   log `flagged` with both cards in the note and report it.
7. Autopilot credits (`autopilot = true`): write nothing to `usage_log` (no row already means used).
   Record the match as `matched` so it's visible.
8. Insert one `monarch_credit_sync` row per handled transaction (status matched / added / flagged / ignored).
9. Insert a `monarch_sync_runs` row with `through_date = today` and a one-line summary.

Rules and account map live in the DB, so new credits only need a `credit_match_rules` row.

## Report (one short post)
Credits marked this week (card, credit, amount), anything flagged, and anything that needs Stephen.
Write nothing else to the dashboard. Never change or delete a hand-logged `usage_log` row without his yes.

## Oura check (until all five purchases post)
Plan: five OURA Ring purchases, each on a different Amex Platinum, each earning that card's $200 OURA Ring Credit.
Cards with the credit: Katie ···1005, ···21002, ···51002; Stephen ···1008, ···1009, ···2005.
Each run: Monarch `GetTransactions` with search "Oura", `transaction_type: All`, from 2026-11-20.
List each Oura purchase (date, card, amount, pending or posted) and each $200 Oura credit (card, posted or not).
Flag any card with two purchases, or a credit on a card with no purchase. Report how many of the five have
posted with their credit. Drop this section once all five purchases and credits have posted.
