-- 015_monarch_sync.sql (applied live 2026-11-22 as 012_monarch_sync)
-- Monthly Monarch -> usage_log reconciliation support. Seed rows (account map, rules) live in the DB only.

create table if not exists monarch_account_map (
  monarch_account_id text primary key,
  card_id uuid not null references cards(id),
  label text not null,
  note text
);
create table if not exists credit_match_rules (
  id serial primary key,
  credit_name_like text not null,
  merchant_patterns text[] not null,
  monarch_category text,
  min_cents int, max_cents int,
  note text
);
create table if not exists monarch_credit_sync (
  monarch_txn_id text primary key,
  txn_date date not null,
  amount_cents int not null,
  merchant text,
  monarch_account_id text,
  credit_id uuid references credits(id),
  period_key text,
  status text not null check (status in ('matched','corrected','added','flagged','ignored')),
  note text,
  synced_at timestamptz not null default now()
);
create table if not exists monarch_sync_runs (
  id serial primary key,
  ran_at timestamptz not null default now(),
  through_date date not null,
  summary text
);
alter table monarch_account_map enable row level security;
alter table credit_match_rules enable row level security;
alter table monarch_credit_sync enable row level security;
alter table monarch_sync_runs enable row level security;
create policy app_full_access on monarch_account_map for all to anon, authenticated using (true) with check (true);
create policy app_full_access on credit_match_rules for all to anon, authenticated using (true) with check (true);
create policy app_full_access on monarch_credit_sync for all to anon, authenticated using (true) with check (true);
create policy app_full_access on monarch_sync_runs for all to anon, authenticated using (true) with check (true);

create or replace function credit_period_key(p_type text, d date) returns text language sql immutable as $$
  select case p_type
    when 'annual' then to_char(d,'YYYY')
    when 'semiannual' then to_char(d,'YYYY') || case when extract(month from d) <= 6 then '-H1' else '-H2' end
    when 'quarterly' then to_char(d,'YYYY') || '-Q' || extract(quarter from d)::int
    when 'monthly' then to_char(d,'YYYY-MM')
    else null end $$;

create or replace view v_manual_credits_current as
select c.id credit_id, cd.owner, cd.display_name card, cd.last4, c.name credit, c.period_type, c.amount_cents,
  credit_period_key(c.period_type, current_date) period_key,
  coalesce((select sum(u.amount_used_cents) from usage_log u where u.credit_id=c.id and u.period_key=credit_period_key(c.period_type, current_date)),0) logged_cents
from credits c join cards cd on cd.id=c.card_id
where c.active and cd.active and not c.autopilot and c.period_type <> 'cardmember_year';
