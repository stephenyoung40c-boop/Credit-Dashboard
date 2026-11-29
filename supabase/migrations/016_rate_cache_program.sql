-- 016: rate_cache keeps one price per hotel, dates AND program (cash, fhr, thc, edit, citi_travel, csp_hotel)
-- so the Trip Finder can hold the SlickTrip cash rate and portal rates side by side.
-- Applied to the live DB 2026-11-29 via Supabase MCP.
alter table public.rate_cache add column if not exists program text not null default 'cash'
  check (program in ('cash','fhr','thc','edit','citi_travel','csp_hotel'));
alter table public.rate_cache add column if not exists booking_url text;
alter table public.rate_cache drop constraint if exists rate_cache_hotel_name_check_in_check_out_key;
alter table public.rate_cache add constraint rate_cache_hotel_dates_program_key unique (hotel_name, check_in, check_out, program);
create index if not exists idx_rate_cache_dates on public.rate_cache (check_in, check_out);
