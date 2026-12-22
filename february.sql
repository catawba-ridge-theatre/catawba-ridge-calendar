lock table public.sponsored_days in share row exclusive mode;
do $$ begin if exists(select 1 from public.sponsored_days) then raise exception 'Review existing reservations before changing months';end if; end $$;
alter table public.participants alter column goal set default 406;
update public.participants set goal=406 where goal=465;
alter table public.sponsored_days add constraint february_dates check(day between 1 and 28 and amount=day);
drop policy if exists "Owners can create their calendar" on public.participants;
create policy "Owners can create their calendar" on public.participants
  for insert to authenticated with check (
    owner_id = (select auth.uid()) and raised = 0 and goal = 406
    and active = true and display_order = 0
    and char_length(btrim(name)) between 1 and 80
    and name !~ '[<>[:cntrl:]]'
    and char_length(initials) between 1 and 4
    and color ~ '^#[a-fA-F0-9]{6}$'
    and slug ~ '^[a-z0-9][a-z0-9-]{0,119}$'
  );
drop policy if exists "Reserve active calendar dates" on public.sponsored_days;
create policy "Reserve active calendar dates" on public.sponsored_days
  for insert to anon, authenticated with check (
    paid = false and amount = day and day between 1 and 28
    and round between 1 and 100 and donor_name is null
    and exists (select 1 from public.participants where id = participant_id and active = true)
  );
create or replace function calendar_private.check_reservation_round()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare expected_round integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.participant_id::text, 0));
  select min(r.n) into expected_round
  from pg_catalog.generate_series(1, 100) as r(n)
  left join (
    select round, count(distinct day) as reserved
    from public.sponsored_days where participant_id = new.participant_id group by round
  ) d on d.round = r.n
  where coalesce(d.reserved, 0) < 28;
  if expected_round is null or new.round <> expected_round then
    raise exception 'Calendar availability changed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function calendar_private.check_reservation_round() from public, anon, authenticated;
drop trigger if exists validate_reservation_round on public.sponsored_days;
create trigger validate_reservation_round before insert on public.sponsored_days
  for each row execute function calendar_private.check_reservation_round();

notify pgrst, 'reload schema';
