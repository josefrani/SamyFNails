-- Store native Firebase Cloud Messaging tokens for Samy administrator devices.
-- This migration is prepared in the repository only; it has not been applied to Supabase.

create table if not exists public.samy_fcm_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fcm_token text not null unique,
  platform text not null default 'android' check (platform in ('android')),
  device_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists samy_fcm_tokens_user_id_idx
  on public.samy_fcm_tokens (user_id);

alter table public.samy_fcm_tokens enable row level security;

grant select, insert, update, delete
  on public.samy_fcm_tokens to authenticated;

grant all
  on public.samy_fcm_tokens to service_role;

drop policy if exists samy_fcm_tokens_admin_manage
  on public.samy_fcm_tokens;

create policy samy_fcm_tokens_admin_manage
  on public.samy_fcm_tokens
  for all
  to authenticated
  using (user_id = auth.uid() and public.is_admin())
  with check (user_id = auth.uid() and public.is_admin());

comment on table public.samy_fcm_tokens is
  'Firebase Cloud Messaging device tokens for Samy Nails administrator push notifications. Tokens are private and only manageable by their owning admin.';
