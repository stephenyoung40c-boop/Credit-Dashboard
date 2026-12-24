-- Year-end reset fixes.
-- 1. Sapphire Preferred $100 hotel credit follows the account anniversary (Chase terms), not Jan 1.
update public.credits set period_type = 'cardmember_year'
 where name = 'Chase Travel Hotel Credit' and period_type = 'annual';

-- 2. View hotel_credit_snapshot: drop credits whose permanent end date has passed, so a retired
--    credit doesn't come back at full value in the new year. (The function already does this.)
do $$
declare
  old_def text := pg_get_viewdef('public.hotel_credit_snapshot'::regclass);
  new_def text := replace(old_def, 'WHERE (cr.active AND cd.active AND',
    'WHERE (cr.active AND cd.active AND (cr.ends_permanently IS NULL OR cr.ends_permanently >= t.d) AND');
begin
  if old_def like '%cr.ends_permanently >= t.d%' then return; end if;
  if new_def = old_def then raise exception 'hotel_credit_snapshot view changed; filter not added'; end if;
  execute 'create or replace view public.hotel_credit_snapshot with (security_invoker = true) as ' || new_def;
end $$;
