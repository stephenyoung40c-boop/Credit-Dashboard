-- 017_trip_allocation_posting.sql
-- Trip Finder holds work with the monthly Monarch sync.
-- Allocation life: planned (saved in Trip Finder) -> committed (booked) -> posted
-- (statement credit matched in monarch_credit_sync, so usage_log already counts it).
-- Trip Finder holds back planned + committed only, so nothing is counted twice.

alter table public.trip_allocations add column if not exists period_key text;
alter table public.trip_allocations add column if not exists book_by date;
alter table public.trip_allocations add column if not exists booked_at timestamptz;
alter table public.trip_allocations add column if not exists posted_at timestamptz;
alter table public.trip_allocations add column if not exists monarch_txn_id text;
alter table public.trip_allocations drop constraint if exists trip_allocations_status_check;
alter table public.trip_allocations add constraint trip_allocations_status_check
  check (status in ('planned', 'committed', 'posted', 'cancelled'));

-- Credits held by trips that haven't posted yet.
create or replace view public.v_trip_holds as
select a.credit_id, a.period_key, sum(a.amount_cents)::int held_cents,
       string_agg(distinct t.title || ' (' || a.status || ')', ', ') trips
from public.trip_allocations a join public.trips t on t.id = a.trip_id
where a.credit_id is not null and a.status in ('planned', 'committed')
  and t.status in ('planning', 'researching', 'booked')
group by a.credit_id, a.period_key;

-- Open hotel credits after trip holds. Same columns as v_open_hotel_credits plus held_cents, held_for.
create or replace view public.v_open_hotel_credits_net as
select v.priority, v.owner, v.card, v.credit, v.program, v.portal, v.amount_cents, v.used_cents,
       coalesce(h.held_cents, 0) held_cents, h.trips held_for,
       greatest(0, v.remaining_cents - coalesce(h.held_cents, 0)) remaining_cents,
       v.per_booking_cap_cents, v.min_nights, v.period_key, v.period_end, v.days_left, v.note
from public.v_open_hotel_credits v
left join public.cards cd on cd.owner = v.owner and cd.display_name = v.card
left join public.credits cr on cr.card_id = cd.id and cr.name = v.credit and cr.active
left join public.v_trip_holds h on h.credit_id = cr.id and (h.period_key = v.period_key or h.period_key is null);

-- Run after each Monarch sync (and on every Trip Finder load). Safe to run any time.
create or replace function public.reconcile_trip_allocations() returns jsonb
language plpgsql as $$
declare
  a record; got int; txn text;
  posted jsonb := '[]'; waiting jsonb := '[]'; overdue jsonb := '[]'; stale jsonb := '[]';
begin
  -- Certs: posted once the redemption is logged for that cert year.
  for a in select ta.id, t.title from trip_allocations ta join trips t on t.id = ta.trip_id
           where ta.status = 'committed' and ta.certificate_id is not null
             and exists (select 1 from cert_redemptions r where r.certificate_id = ta.certificate_id
                         and (ta.period_key is null or r.year::text = ta.period_key)) loop
    update trip_allocations set status = 'posted', posted_at = now() where id = a.id;
    posted := posted || jsonb_build_object('trip', a.title, 'kind', 'cert');
  end loop;

  -- Credits: posted when matched Monarch statement credits for that credit and period,
  -- dated on or after the booking, cover the allocation (within $1).
  for a in select ta.*, t.title, coalesce(ta.booked_at, ta.created_at)::date since,
                  cd.owner, cd.display_name card, cr.name credit
           from trip_allocations ta join trips t on t.id = ta.trip_id
           join credits cr on cr.id = ta.credit_id join cards cd on cd.id = cr.card_id
           where ta.status = 'committed' and ta.credit_id is not null loop
    select coalesce(sum(s.amount_cents), 0), max(s.monarch_txn_id) into got, txn
      from monarch_credit_sync s
     where s.credit_id = a.credit_id and s.status in ('matched', 'corrected', 'added')
       and (a.period_key is null or s.period_key = a.period_key)
       and s.txn_date >= a.since - 3;
    -- Subtract what earlier posted allocations on the same credit and period already claimed.
    got := got - coalesce((select sum(p.amount_cents) from trip_allocations p
                           where p.credit_id = a.credit_id and p.status = 'posted'
                             and p.period_key is not distinct from a.period_key
                             and coalesce(p.booked_at, p.created_at)::date >= a.since - 3), 0);
    if got >= a.amount_cents - 100 then
      update trip_allocations set status = 'posted', posted_at = now(), monarch_txn_id = txn where id = a.id;
      posted := posted || jsonb_build_object('trip', a.title, 'owner', a.owner, 'card', a.card, 'credit', a.credit, 'cents', a.amount_cents);
    elsif current_date - a.since > 60 then
      overdue := overdue || jsonb_build_object('trip', a.title, 'owner', a.owner, 'card', a.card, 'credit', a.credit,
                                               'cents', a.amount_cents, 'booked', a.since);
    else
      waiting := waiting || jsonb_build_object('trip', a.title, 'owner', a.owner, 'card', a.card, 'credit', a.credit,
                                               'cents', a.amount_cents, 'booked', a.since);
    end if;
  end loop;

  -- Saved plans whose book-by date passed without booking (credits may have reset).
  for a in select distinct t.title, ta.book_by from trip_allocations ta join trips t on t.id = ta.trip_id
           where ta.status = 'planned' and ta.book_by < current_date and t.status = 'planning' loop
    stale := stale || jsonb_build_object('trip', a.title, 'book_by', a.book_by);
  end loop;

  -- Booked trips whose stay is over and every allocation posted or cancelled: completed.
  update trips t set status = 'completed'
   where t.status = 'booked' and t.check_out < current_date
     and not exists (select 1 from trip_allocations x where x.trip_id = t.id and x.status in ('planned', 'committed'));

  return jsonb_build_object('posted', posted, 'waiting', waiting, 'overdue', overdue, 'stale_plans', stale);
end $$;
