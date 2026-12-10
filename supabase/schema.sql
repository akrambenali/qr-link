-- =====================================================================
-- QR Boutique — schéma Supabase
-- À exécuter une fois dans Supabase : SQL Editor → New query → coller → Run.
-- Le script peut être relancé sans risque (il ne supprime aucune donnée).
-- =====================================================================

-- ---------- Identifiant court pour les liens des QR codes ----------
-- 8 caractères sans lettres ambiguës (0/o, 1/l/i) : ~ 1 000 milliards de combinaisons.
create or replace function public.short_id(len int default 8)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  result text := '';
begin
  for i in 1..len loop
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return result;
end;
$$;

-- ---------- Table des boutiques ----------
create table if not exists public.shops (
  id          text primary key default public.short_id(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 300),
  logo_url    text check (logo_url ~* '^https?://'),
  shop_url    text check (char_length(shop_url) <= 500),
  color       text not null default '#4f46e5' check (color ~* '^#[0-9a-f]{6}$'),
  phone       text check (char_length(phone) <= 40),
  address     text check (char_length(address) <= 200),
  socials     jsonb not null default '{}'::jsonb check (jsonb_typeof(socials) = 'object'),
  active      boolean not null default true,
  scan_count  bigint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists shops_owner_idx on public.shops (owner_id, updated_at desc);

-- Mise à jour automatique de updated_at, et le propriétaire / compteur ne peuvent pas être modifiés à la main
create or replace function public.shops_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.owner_id   := old.owner_id;
  new.created_at := old.created_at;
  if current_setting('qr_boutique.counting', true) is distinct from 'on' then
    new.scan_count := old.scan_count;
  end if;
  return new;
end;
$$;

drop trigger if exists shops_before_update on public.shops;
create trigger shops_before_update
  before update on public.shops
  for each row execute function public.shops_before_update();

-- ---------- Sécurité (Row Level Security) ----------
alter table public.shops enable row level security;

-- Tout le monde (clients qui scannent) peut lire une boutique active ; le propriétaire voit aussi les siennes désactivées
drop policy if exists "shops_public_read" on public.shops;
create policy "shops_public_read" on public.shops
  for select to anon, authenticated
  using (active or owner_id = (select auth.uid()));

-- Seul l'utilisateur connecté peut créer / modifier / supprimer SES boutiques
drop policy if exists "shops_owner_insert" on public.shops;
create policy "shops_owner_insert" on public.shops
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "shops_owner_update" on public.shops;
create policy "shops_owner_update" on public.shops
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "shops_owner_delete" on public.shops;
create policy "shops_owner_delete" on public.shops
  for delete to authenticated
  using (owner_id = (select auth.uid()));

grant select on public.shops to anon;
grant select, insert, update, delete on public.shops to authenticated;

-- ---------- Compteur de scans ----------
-- Appelé par la page boutique ; ne peut que faire +1 sur une boutique active.
create or replace function public.record_scan(shop_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('qr_boutique.counting', 'on', true);
  update public.shops set scan_count = scan_count + 1 where id = shop_id and active;
  perform set_config('qr_boutique.counting', 'off', true);
end;
$$;

revoke all on function public.record_scan(text) from public;
grant execute on function public.record_scan(text) to anon, authenticated;

-- ---------- Stockage des logos ----------
-- Bucket public : les logos sont visibles par tous (nécessaire pour la page boutique).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Chaque utilisateur ne peut écrire que dans son dossier : logos/<son id>/...
drop policy if exists "logos_owner_select" on storage.objects;
create policy "logos_owner_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "logos_owner_insert" on storage.objects;
create policy "logos_owner_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'logos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "logos_owner_update" on storage.objects;
create policy "logos_owner_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "logos_owner_delete" on storage.objects;
create policy "logos_owner_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = (select auth.uid())::text);
