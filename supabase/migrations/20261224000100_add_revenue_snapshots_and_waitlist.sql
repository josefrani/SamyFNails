-- Revenue snapshots and private waitlist for Samy F. Nails
create table if not exists public.service_prices (
  service_id uuid primary key references public.services(id) on delete cascade,
  price numeric(12,2) not null default 0 check (price >= 0),
  updated_at timestamptz not null default now()
);
alter table public.service_prices enable row level security;
drop policy if exists "Admins manage service prices" on public.service_prices;
create policy "Admins manage service prices" on public.service_prices
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.booking_service_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  service_id uuid references public.services(id) on delete set null,
  service_name text not null,
  price numeric(12,2) not null default 0 check (price >= 0),
  created_at timestamptz not null default now(),
  unique (booking_id, service_name)
);
alter table public.booking_service_items enable row level security;
drop policy if exists "Admins read booking service items" on public.booking_service_items;
create policy "Admins read booking service items" on public.booking_service_items
  for select to authenticated using (public.is_admin());

create or replace function public.samy_snapshot_booking_services()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_meta jsonb;
begin
  if pg_catalog.left(coalesce(new.notes, ''), 17) <> '[[SAMY_NAILS_V1]]' then return new; end if;
  begin v_meta := pg_catalog.substr(new.notes, 18)::jsonb;
  exception when others then return new; end;
  insert into public.booking_service_items (booking_id, service_id, service_name, price)
  select new.id, s.id, s.name, coalesce(sp.price, 0)
  from pg_catalog.jsonb_array_elements_text(coalesce(v_meta->'service_ids', '[]'::jsonb)) as ids(service_id)
  join public.services s on s.id::text = ids.service_id
  left join public.service_prices sp on sp.service_id = s.id
  on conflict (booking_id, service_name) do nothing;
  return new;
end;
$$;
drop trigger if exists samy_snapshot_booking_services on public.bookings;
create trigger samy_snapshot_booking_services after insert on public.bookings
for each row execute function public.samy_snapshot_booking_services();

insert into public.service_prices(service_id, price)
select id, 0 from public.services on conflict (service_id) do nothing;

create table if not exists public.samy_waitlist (
  id uuid primary key default gen_random_uuid(),
  client_name text not null check (char_length(trim(client_name)) between 1 and 200),
  client_phone text not null check (char_length(trim(client_phone)) between 6 and 80),
  requested_date date,
  preferred_time text,
  service_ids jsonb not null default '[]'::jsonb check (jsonb_typeof(service_ids) = 'array'),
  note text not null default '',
  status text not null default 'pendiente' check (status in ('pendiente','avisada','reservada','cancelada')),
  created_at timestamptz not null default now()
);
alter table public.samy_waitlist enable row level security;
drop policy if exists "Anyone can request waitlist" on public.samy_waitlist;
create policy "Anyone can request waitlist" on public.samy_waitlist
  for insert to anon, authenticated with check (
    char_length(trim(client_name)) between 1 and 200
    and char_length(trim(client_phone)) between 6 and 80
    and char_length(coalesce(note,'')) <= 500
  );
drop policy if exists "Admins manage waitlist" on public.samy_waitlist;
create policy "Admins manage waitlist" on public.samy_waitlist
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
