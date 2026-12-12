-- Seed inicial para BA After Hours 2026
-- Cambiá 'ba2026-privado-x9k2' por el token secreto que quieras usar en el QR
-- y ajustá las fechas al día real de la fiesta (horario Argentina -03:00).

with inserted_event as (
  insert into events (
    name,
    access_token,
    timezone,
    official_start,
    h1_end,
    official_end,
    after_end,
    after_enabled,
    registration_open
  ) values (
    'BA After Hours 2026',
    'ba2026-privado-x9k2',
    'America/Argentina/Buenos_Aires',
    '2026-12-18 19:00:00-03',
    '2026-12-18 22:00:00-03',
    '2026-12-19 01:00:00-03',
    '2026-12-19 06:00:00-03',
    true,
    true
  )
  on conflict (access_token) do update set name = excluded.name
  returning id
)
insert into beverages (event_id, slug, name, icon, is_alcoholic, is_water, sort_order)
select id, v.slug, v.name, v.icon, v.is_alcoholic, v.is_water, v.sort_order
from inserted_event,
(values
  ('gin_tonic',    'Gin Tonic',    '🍸', true,  false, 1),
  ('fernet',       'Fernet',       '🥃', true,  false, 2),
  ('birrita',      'Birrita',      '🍺', true,  false, 3),
  ('vino',         'Vino',         '🍷', true,  false, 4),
  ('aperol',       'Aperol',       '🍹', true,  false, 5),
  ('campari',      'Campari',      '🍊', true,  false, 6),
  ('vodka_speed',  'Vodka Speed',  '⚡', true,  false, 7),
  ('otro_trago',   'Otro trago',   '🥂', true,  false, 8),
  ('agua_tactica', 'Agua táctica', '💧', false, true,  9)
) as v(slug, name, icon, is_alcoholic, is_water, sort_order)
on conflict (event_id, slug) do nothing;
