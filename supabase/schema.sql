-- schema.sql — run this once in Supabase: SQL Editor → New query → paste → Run.
-- Safe to run again: it skips or replaces what already exists.
--
-- Then run the private setup file (family e-mails, Dana's wishes, special days
-- and the prize draw). That file is NOT in this repository on purpose: the repo
-- is public and the surprise must not leak.
--
-- How it's protected: the web page only talks to the database through the
-- functions at the bottom ("RPC"). The tables themselves can't be read from
-- the web at all, so nobody can peek at tomorrow's amount, not even with the
-- browser's developer tools. The date is checked here in the database
-- (Prague time), so changing the clock on the iPad doesn't help either.

-- ─────────────────────────────── Tables ───────────────────────────────

-- The five family members who may sign in.
create table if not exists family (
  email     text primary key,                 -- always lower-case
  name      text not null,                    -- "Ondra"
  vocative  text not null,                    -- "Ondro" (for "Ahoj Ondro!")
  role      text not null check (role in ('child', 'dana', 'tester')),
  test_date date                              -- tester only: "pretend today is…"
);
-- Tester only: see the calendar as a child ('child') or as Dana ('dana').
alter table family add column if not exists test_view text not null default 'child'
  check (test_view in ('child', 'dana'));

-- The 2× coin: every child (and the tester) may double one window per month.
alter table family add column if not exists double_used boolean not null default false;

-- Dana's wheel of fortune: one spin per month. The prize is drawn here in
-- the database (wheel_item), the page only animates the wheel to it.
create table if not exists wheel_items (
  id       int primary key,              -- position on the wheel, 1, 2, 3… clockwise
  provider text not null,                -- who gives it: Rodina, Pavel, Andy, Ondra, Michal
  text     text not null,                -- what Dana gets
  icon     text not null default '🎁'
);
alter table family add column if not exists wheel_item int;
alter table family add column if not exists wheel_at timestamptz;

-- The Christmas slot machine (children, after window 24). How each pull of
-- the lever ends is set in the private setup file, not here, so the outcome
-- stays a surprise even for someone reading this public code.
--   kind 'reels': three symbols line up and the child gets `value` Kč;
--   kind 'multiplier': the multiplier reel stops on ×`value`.
create table if not exists bonus_steps (
  step  int primary key,
  kind  text not null check (kind in ('reels', 'multiplier')),
  value int  not null,
  note  text not null default ''
);
-- who: the child's name for a sequence of their own; '' = everyone else.
alter table bonus_steps add column if not exists who text not null default '';
alter table bonus_steps drop constraint if exists bonus_steps_pkey;
create unique index if not exists bonus_steps_who_step on bonus_steps (who, step);
alter table family add column if not exists bonus_amount int;     -- null = not played yet
-- What this child plays for, e.g. 'MacBook', and its picture: devices | computer | laptop.
-- null = 'počítač nebo mobil' with the devices picture. Set in the private SQL file.
alter table family add column if not exists bonus_prize text;
alter table family add column if not exists bonus_icon text;
alter table family add column if not exists bonus_at timestamptz;

-- Dana's Christmas Eve puzzle: after window 24 she puts a picture together
-- from 16 pieces; the picture shows what to look for at home. The picture and
-- the texts are set in the private setup file, so they stay a surprise.
create table if not exists dana_puzzle (
  id      int  primary key default 1 check (id = 1),
  image   text not null,                -- data: URL of the picture
  found   text not null default ''      -- shown once the picture is complete
);
alter table family add column if not exists puzzle_at timestamptz;   -- null = not solved yet

-- One row = one window of one person. Children (and the tester) have an
-- amount; Dana's rows have none, her windows show a wish instead.
create table if not exists windows (
  email     text not null references family (email) on delete cascade on update cascade,
  day       int  not null check (day between 1 and 31),
  amount    int,                              -- Kč; null for Dana
  opened_at timestamptz,                      -- null = still closed
  primary key (email, day)
);

-- This window's win was doubled by the 2× coin.
alter table windows add column if not exists doubled boolean not null default false;

-- Dana's 31 wishes.
create table if not exists wishes (
  day  int primary key check (day between 1 and 31),
  text text not null
);

-- Greetings shown above the calendar on special days (Mikuláš, Christmas…).
-- birthday_names see birthday_message instead of message.
create table if not exists special_days (
  day              int primary key check (day between 1 and 31),
  message          text not null,
  birthday_message text,
  birthday_names   text[]
);

-- Nothing is readable or writable from the web directly.
alter table family       enable row level security;
alter table windows      enable row level security;
alter table wishes       enable row level security;
alter table special_days enable row level security;
alter table wheel_items  enable row level security;
alter table bonus_steps  enable row level security;
alter table dana_puzzle enable row level security;
revoke all on family, windows, wishes, special_days, wheel_items, bonus_steps, dana_puzzle from anon, authenticated;

-- ─────────────────────── Only family may sign up ───────────────────────

create or replace function only_family_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.family where email = lower(new.email)) then
    raise exception 'Tento e-mail není v rodinném seznamu.';
  end if;
  return new;
end $$;

drop trigger if exists only_family_signup on auth.users;
create trigger only_family_signup before insert on auth.users
  for each row execute function only_family_signup();

-- ─────────────────────────────── Helpers ───────────────────────────────

-- The signed-in family member (or an error for anyone else).
create or replace function me() returns family
language plpgsql stable security definer set search_path = public as $$
declare m family;
begin
  select * into m from family where email = lower(auth.jwt() ->> 'email');
  if not found then raise exception 'not_family'; end if;
  return m;
end $$;

-- "Today" in Prague, or the tester's pretend date.
create or replace function today_for(m family) returns date
language sql stable as $$
  select case when m.role = 'tester' and m.test_date is not null
              then m.test_date
              else (now() at time zone 'Europe/Prague')::date end;
$$;

-- The role the page should show: the tester can look at it as Dana.
create or replace function view_role(m family) returns text
language sql stable as $$
  select case when m.role = 'tester' and m.test_view = 'dana' then 'dana' else m.role end;
$$;

-- What a window is worth after the 2× coin.
create or replace function won(w windows) returns int
language sql immutable as $$
  select w.amount * case when w.doubled then 2 else 1 end;
$$;

-- Everything a person has won: opened windows plus the slot machine.
create or replace function total_for(m family) returns int
language sql stable security definer set search_path = public as $$
  select (select coalesce(sum(won(w)), 0) from windows w
           where w.email = m.email and w.opened_at is not null)::int
         + coalesce(m.bonus_amount, 0);
$$;

-- Whose sequence of the slot machine this person plays: their own, if there is one.
create or replace function bonus_who(m family) returns text
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from bonus_steps where who = m.name) then m.name else '' end;
$$;

-- May this person play the slot machine now? Children only, once window 24 is open.
create or replace function bonus_ready(m family) returns boolean
language sql stable security definer set search_path = public as $$
  select view_role(m) <> 'dana'
     and m.bonus_amount is null
     and exists (select 1 from windows where email = m.email and day = 24 and opened_at is not null)
     and exists (select 1 from bonus_steps where who = bonus_who(m));
$$;

-- Which window number is "today"? null outside 1–31 December 2026.
create or replace function day_for(d date) returns int
language sql immutable as $$
  select case when d between date '2026-12-01' and date '2026-12-31'
              then extract(day from d)::int end;
$$;

-- ─────────────────────────── The prize draw ────────────────────────────
-- Every child gets exactly 3 000 Kč over 31 days:
--   10× 1 Kč, 3× 250 Kč, 1× 500 Kč (never in days 1–10),
--   17× 10–200 Kč in steps of 10, together 1 740 Kč.
-- Children are drawn one after another; for each one we try many random
-- plans and keep the one that matches the siblings' amounts on the fewest days.
-- Run it from the SQL Editor only: select draw_prizes();

create or replace function draw_one_plan() returns int[]
language plpgsql volatile as $$
declare
  mids int[] := '{}';
  pool int[];
  total int := 0;
  i int;
  pos int;
begin
  for i in 1..17 loop
    mids := mids || ((1 + floor(random() * 20))::int * 10);   -- 10, 20 … 200
  end loop;
  select sum(x) into total from unnest(mids) x;
  while total <> 1740 loop                                   -- nudge to exactly 1 740
    i := 1 + floor(random() * 17)::int;
    if total > 1740 and mids[i] > 10 then
      mids[i] := mids[i] - 10; total := total - 10;
    elsif total < 1740 and mids[i] < 200 then
      mids[i] := mids[i] + 10; total := total + 10;
    end if;
  end loop;

  pool := mids || array_fill(1, array[10]) || array[250, 250, 250];   -- 30 values
  select array_agg(x order by random()) into pool from unnest(pool) x;

  pos := 11 + floor(random() * 21)::int;                     -- 500 Kč lands on day 11–31
  return pool[1:pos - 1] || 500 || pool[pos:30];
end $$;

create or replace function draw_prizes(force boolean default false) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  kid record;
  plan int[];
  best int[];
  clashes int;
  best_clashes int;
  attempt int;
  report text := '';
begin
  if not force and exists (
       select 1 from windows w join family f using (email)
       where w.opened_at is not null and f.role <> 'tester') then
    raise exception 'Někdo už okénko otevřel. Nové losování by mu změnilo výhry. (Pokud opravdu chceš: select draw_prizes(true);)';
  end if;

  delete from windows;
  update family set double_used = false, bonus_amount = null, bonus_at = null;

  -- Dana: 31 windows without money.
  insert into windows (email, day)
    select email, d from family, generate_series(1, 31) d where role = 'dana';

  -- Children first, then the tester.
  for kid in select * from family where role in ('child', 'tester')
             order by (role = 'tester'), name loop
    best := null;
    best_clashes := 999;
    for attempt in 1..2000 loop
      plan := draw_one_plan();
      select count(*) into clashes
        from unnest(plan) with ordinality as p(amount, day)
        where exists (select 1 from windows w join family f using (email)
                      where f.role = 'child' and w.day = p.day and w.amount = p.amount);
      if clashes < best_clashes then
        best := plan; best_clashes := clashes;
      end if;
      exit when best_clashes = 0;
    end loop;

    insert into windows (email, day, amount)
      select kid.email, p.day, p.amount
      from unnest(best) with ordinality as p(amount, day);

    report := report || kid.name || ': ' ||
      (select sum(x) from unnest(best) x) || ' Kč, stejná částka jako sourozenec ve ' ||
      best_clashes || ' dnech' || E'\n';
  end loop;
  return report;
end $$;

-- ───────────────────── Functions the web page calls ────────────────────

-- Everything the page needs to draw the calendar for the signed-in person.
-- Amounts and wishes are only included for windows already opened.
create or replace function get_state() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  m family := me();
  today date := today_for(m);
  d int := day_for(today);
begin
  return json_build_object(
    'name',      m.name,
    'vocative',  m.vocative,
    'role',      view_role(m),
    'tester',    m.role = 'tester',
    'test_view', m.test_view,
    'today',     today,
    'today_day', d,
    'test_date', m.test_date,
    'double_used', m.double_used,
    'total',     total_for(m),
    'bonus',     json_build_object('ready', bonus_ready(m), 'amount', m.bonus_amount,
                                   'prize', m.bonus_prize, 'icon', m.bonus_icon),
    'puzzle',    json_build_object('ready', puzzle_ready(m), 'solved', m.puzzle_at is not null),
    'windows',   (select coalesce(json_agg(json_build_object(
                     'day',    w.day,
                     'opened', w.opened_at is not null,
                     'amount', case when w.opened_at is not null then won(w) end,
                     'doubled', w.opened_at is not null and w.doubled,
                     'wish',   case when w.opened_at is not null and view_role(m) = 'dana'
                                    then (select text from wishes where day = w.day) end
                   ) order by w.day), '[]'::json)
                   from windows w where w.email = m.email),
    'wheel',     case when view_role(m) = 'dana' then json_build_object(
                   'items',  (select coalesce(json_agg(json_build_object(
                                'id', i.id, 'provider', i.provider, 'text', i.text, 'icon', i.icon
                              ) order by i.id), '[]'::json) from wheel_items i),
                   'result', m.wheel_item) end,
    'special',   (select case when m.name = any (coalesce(s.birthday_names, '{}'))
                              then coalesce(s.birthday_message, s.message)
                              else s.message end
                   from special_days s where s.day = d)
  );
end $$;

-- Open one window: today's, or a missed one from an earlier day.
-- p_double = the child tapped the 2× coin first. It only counts for a window
-- that is still closed (so never after the amount is known) and only once.
drop function if exists open_window(int);
create or replace function open_window(p_day int, p_double boolean default false) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  m family := me();
  d int := day_for(today_for(m));
  w windows;
  use_double boolean;
begin
  if d is null then raise exception 'closed'; end if;
  if p_day < 1 or p_day > d then raise exception 'not_yet'; end if;
  use_double := coalesce(p_double, false);
  if use_double and (view_role(m) = 'dana' or m.double_used) then
    raise exception 'double_used';
  end if;

  update windows set opened_at = now(), doubled = use_double and amount is not null
    where email = m.email and day = p_day and opened_at is null
    returning * into w;
  if found then
    if w.doubled then
      update family set double_used = true where email = m.email;
    end if;
  else
    select * into w from windows where email = m.email and day = p_day;
    if not found then raise exception 'no_window'; end if;
  end if;

  return json_build_object(
    'day',    w.day,
    'amount', won(w),
    'doubled', w.doubled,
    'double_used', (select double_used from family where email = m.email),
    'wish',   case when view_role(m) = 'dana' then (select text from wishes where day = w.day) end,
    'total',  total_for((select f from family f where f.email = m.email)),
    'bonus_ready', bonus_ready((select f from family f where f.email = m.email)),
    'puzzle_ready', puzzle_ready((select f from family f where f.email = m.email))
  );
end $$;

-- Tester only: pretend today is another day (null = back to the real date).
create or replace function set_test_date(p_date date) returns void
language plpgsql volatile security definer set search_path = public as $$
declare m family := me();
begin
  if m.role <> 'tester' then raise exception 'only_tester'; end if;
  update family set test_date = p_date where email = m.email;
end $$;

-- Tester only: look at the calendar as a child or as Dana.
create or replace function set_test_view(p_view text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare m family := me();
begin
  if m.role <> 'tester' then raise exception 'only_tester'; end if;
  update family set test_view = p_view where email = m.email;
end $$;

-- Tester only: close all of your own windows again.
create or replace function reset_my_windows() returns void
language plpgsql volatile security definer set search_path = public as $$
declare m family := me();
begin
  if m.role <> 'tester' then raise exception 'only_tester'; end if;
  update windows set opened_at = null, doubled = false where email = m.email;
  update family set double_used = false, wheel_item = null, wheel_at = null,
                    bonus_amount = null, bonus_at = null, puzzle_at = null where email = m.email;
end $$;

-- Dana: may she do the Christmas Eve puzzle? Once window 24 is open.
create or replace function puzzle_ready(m family) returns boolean
language sql stable security definer set search_path = public as $$
  select view_role(m) = 'dana'
     and exists (select 1 from windows where email = m.email and day = 24 and opened_at is not null)
     and exists (select 1 from dana_puzzle);
$$;

-- Dana: the puzzle picture (and, once solved, what it means).
create or replace function get_puzzle() returns json
language plpgsql stable security definer set search_path = public as $$
declare m family := me(); p dana_puzzle;
begin
  if not puzzle_ready(m) then raise exception 'puzzle_not_ready'; end if;
  select * into p from dana_puzzle;
  return json_build_object('image', p.image, 'solved', m.puzzle_at is not null,
                           'found', case when m.puzzle_at is not null then p.found end);
end $$;

-- Dana: the picture is complete. Saves it and returns what to look for.
create or replace function solve_puzzle() returns json
language plpgsql volatile security definer set search_path = public as $$
declare m family := me();
begin
  if not puzzle_ready(m) then raise exception 'puzzle_not_ready'; end if;
  update family set puzzle_at = coalesce(puzzle_at, now()) where email = m.email;
  return json_build_object('found', (select d.found from dana_puzzle d));
end $$;

-- Children: play the Christmas slot machine (once, after opening window 24).
-- Returns how every pull of the lever ends and the final prize; it is saved
-- at once, so closing the page halfway changes nothing.
create or replace function play_bonus() returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  m family := me();
  amount int := 0;
  s bonus_steps;
  mine text := bonus_who(m);
begin
  if not bonus_ready(m) then raise exception 'bonus_not_ready'; end if;
  for s in select * from bonus_steps where who = mine order by step loop
    amount := case s.kind when 'reels' then amount + s.value else amount * s.value end;
  end loop;
  update family set bonus_amount = amount, bonus_at = now() where email = m.email;
  return json_build_object(
    'steps',  (select json_agg(json_build_object('kind', kind, 'value', value, 'note', note) order by step)
                 from bonus_steps where who = mine),
    'amount', amount,
    'total',  total_for((select f from family f where f.email = m.email)));
end $$;

-- Dana: spin the wheel of fortune. Once per month, only in December.
-- Returns the id of the prize; the page turns the wheel to it.
create or replace function spin_wheel() returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  m family := me();
  prize int;
begin
  if view_role(m) <> 'dana' then raise exception 'only_dana'; end if;
  if day_for(today_for(m)) is null then raise exception 'wheel_closed'; end if;
  if m.wheel_item is not null then raise exception 'wheel_used'; end if;
  select id into prize from wheel_items order by random() limit 1;
  if prize is null then raise exception 'wheel_empty'; end if;
  update family set wheel_item = prize, wheel_at = now() where email = m.email;
  return prize;
end $$;

-- Tester only: how is everybody doing?
create or replace function overview() returns json
language plpgsql stable security definer set search_path = public as $$
declare m family := me();
begin
  if m.role <> 'tester' then raise exception 'only_tester'; end if;
  return (select json_agg(json_build_object(
            'name',   f.name,
            'role',   f.role,
            'opened', (select count(*) from windows w where w.email = f.email and w.opened_at is not null),
            'total',  total_for(f),
            'bonus',  f.bonus_amount,
            'puzzle', f.puzzle_at is not null,
            'double_used', f.double_used,
            'wheel', (select i.provider || ': ' || i.text from wheel_items i where i.id = f.wheel_item)
          ) order by (f.role = 'tester'), (f.role = 'dana'), f.name)
          from family f);
end $$;

-- Who may call what: the page's functions only for signed-in users,
-- the helpers and the draw for nobody on the web.
revoke execute on function me(), today_for(family), view_role(family), day_for(date), won(windows),
  draw_one_plan(), draw_prizes(boolean), only_family_signup(), get_state(), open_window(int, boolean),
  set_test_date(date), set_test_view(text), reset_my_windows(), overview(),
  spin_wheel(), total_for(family), bonus_ready(family), bonus_who(family), play_bonus(),
  puzzle_ready(family), get_puzzle(), solve_puzzle()
  from public, anon, authenticated;
grant execute on function get_state(), open_window(int, boolean), set_test_date(date),
  set_test_view(text), reset_my_windows(), overview(), spin_wheel(), play_bonus(),
  get_puzzle(), solve_puzzle() to authenticated;

-- Tell the web API (PostgREST) to pick up the new or changed functions right away.
notify pgrst, 'reload schema';
