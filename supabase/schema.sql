-- BA After Hours 2026 — Esquema P0 (PostgreSQL / Supabase)
create extension if not exists "pgcrypto";

-- 1. Eventos (horarios y estado configurables sin redespliegue)
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'BA After Hours 2026',
  access_token text not null unique,
  timezone text not null default 'America/Argentina/Buenos_Aires',
  official_start timestamptz not null,
  h1_end timestamptz not null,
  official_end timestamptz not null,
  after_end timestamptz not null,
  after_enabled boolean not null default true,
  registration_open boolean not null default true,
  -- Identidad colectiva global (Producción)
  current_identity_code text not null default 'insufficient_data',
  current_identity_label text not null default 'Estamos analizando los datos',
  current_identity_reason text not null default 'Muestra insuficiente.',
  identity_updated_at timestamptz,
  -- Identidad colectiva global aislada (Modo Simulación)
  sim_identity_code text not null default 'insufficient_data',
  sim_identity_label text not null default 'Estamos analizando los datos',
  sim_identity_reason text not null default 'Muestra insuficiente.',
  sim_identity_updated_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2. Bebidas configurables
create table if not exists beverages (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  slug text not null,
  name text not null,
  icon text not null,
  is_alcoholic boolean not null default true,
  is_water boolean not null default false,
  sort_order int not null default 0,
  active boolean not null default true,
  unique (event_id, slug)
);

-- 3. Registros de bebidas (idempotentes y con aislamiento de simulación)
create table if not exists beverage_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  beverage_id uuid not null references beverages(id),
  session_id uuid not null,
  idempotency_key text not null,
  phase text not null check (phase in ('H1', 'H2', 'AFTER', 'OUT_OF_WINDOW')),
  is_simulation boolean not null default false,
  status text not null default 'active' check (status in ('active', 'undone', 'admin_removed')),
  created_at timestamptz not null default now(),
  unique (event_id, idempotency_key)
);

create index if not exists idx_reg_event_sim_status
  on beverage_registrations(event_id, is_simulation, status, created_at);

create index if not exists idx_reg_session
  on beverage_registrations(session_id, created_at desc);

-- 4. Historial global de identidades colectivas
create table if not exists identity_history (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  identity_code text not null,
  identity_label text not null,
  reason text,
  is_simulation boolean not null default false,
  created_at timestamptz not null default now()
);

-- 5. Auditoría de correcciones y cambios administrativos (P0)
create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  action text not null,
  target_id text,
  previous_value jsonb,
  new_value jsonb,
  actor text not null default 'admin',
  created_at timestamptz not null default now()
);

-- 6. Rate limiting para autenticación de Admin
create table if not exists admin_auth_attempts (
  ip_hash text primary key,
  attempts int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- Row Level Security (RLS)
-- Todas las escrituras pasan exclusivamente por Next.js API Routes con service_role.
alter table events enable row level security;
alter table beverages enable row level security;
alter table beverage_registrations enable row level security;
alter table identity_history enable row level security;
alter table audit_logs enable row level security;
alter table admin_auth_attempts enable row level security;

-- Políticas de lectura mínima para Supabase Realtime (sin exponer logs ni auth)
drop policy if exists "Read active beverages" on beverages;
create policy "Read active beverages" on beverages for select using (active = true);

drop policy if exists "Read active registrations" on beverage_registrations;
create policy "Read active registrations" on beverage_registrations for select using (status = 'active');

drop policy if exists "Read identity history" on identity_history;
create policy "Read identity history" on identity_history for select using (true);

drop policy if exists "Read events" on events;
create policy "Read events" on events for select using (true);

-- Habilitar Realtime
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'beverage_registrations'
  ) then
    alter publication supabase_realtime add table beverage_registrations;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'events'
  ) then
    alter publication supabase_realtime add table events;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'identity_history'
  ) then
    alter publication supabase_realtime add table identity_history;
  end if;
end $$;
