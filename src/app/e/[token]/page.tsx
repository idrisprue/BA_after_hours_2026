'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

interface Beverage {
  id: string;
  name: string;
  icon: string;
  is_alcoholic: boolean;
  is_water: boolean;
}

interface EventPayload {
  event: {
    name: string;
    current_identity_label: string;
    current_identity_reason: string;
  };
  beverages: Beverage[];
  stats: {
    totalAlcoholic: number;
    totalWater: number;
    activeSessions: number;
    countsByBeverage: Record<string, number>;
  };
  ownCountsByBeverage?: Record<string, number>;
  challengeHighlights?: {
    leader: { name: string; emoji: string; count: number } | null;
    quietest: { name: string; emoji: string; count: number } | null;
  };
  autoBingo?: {
    five_same: boolean;
    ten_waters: boolean;
    zero_alcohol: boolean;
    four_distinct: boolean;
  };
}

export default function WrappedPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [sim, setSim] = useState(false);
  const [data, setData] = useState<EventPayload | null>(null);
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    const isSim = new URLSearchParams(window.location.search).get('sim') === '1';
    setSim(isSim);
    const sid = localStorage.getItem('ba_after_hours_session_id') || '';
    const qs = new URLSearchParams({ token, sessionId: sid });
    if (isSim) qs.set('sim', '1');
    fetch(`/api/event?${qs.toString()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setData(j));
  }, [token]);

  const topDrinks = useMemo(() => {
    if (!data) return [];
    const total = data.stats.totalAlcoholic || 1;
    return data.beverages
      .filter((b) => b.is_alcoholic)
      .map((b) => {
        const count = data.stats.countsByBeverage[b.id] ?? 0;
        return { ...b, count, pct: Math.round((count / total) * 100) };
      })
      .filter((b) => b.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);
  }, [data]);

  const waterPct = useMemo(() => {
    if (!data) return 0;
    const total = data.stats.totalAlcoholic + data.stats.totalWater;
    return total > 0 ? Math.round((data.stats.totalWater / total) * 100) : 0;
  }, [data]);

  const avgPerPerson = useMemo(() => {
    if (!data || data.stats.activeSessions === 0) return '0';
    return (data.stats.totalAlcoholic / data.stats.activeSessions).toFixed(1);
  }, [data]);

  const ownSummary = useMemo(() => {
    if (!data?.ownCountsByBeverage) return { total: 0, water: 0, fav: null as Beverage | null };
    let total = 0;
    let water = 0;
    let fav: Beverage | null = null;
    let max = 0;
    for (const b of data.beverages) {
      const c = data.ownCountsByBeverage[b.id] ?? 0;
      if (c <= 0) continue;
      total += c;
      if (b.is_water) water += c;
      else if (c > max) {
        max = c;
        fav = b;
      }
    }
    return { total, water, fav };
  }, [data]);

  const badges = useMemo(() => {
    if (!data) return [];
    const list: { icon: string; title: string; subtitle: string }[] = [];

    if (data.challengeHighlights?.leader) {
      list.push({
        icon: '🏆',
        title: 'MVP de la barra',
        subtitle: `${data.challengeHighlights.leader.emoji} ${data.challengeHighlights.leader.name} (${data.challengeHighlights.leader.count} tragos)`,
      });
    }
    if (
      data.challengeHighlights?.quietest &&
      data.challengeHighlights.quietest.name !== data.challengeHighlights.leader?.name
    ) {
      list.push({
        icon: '🕊️',
        title: 'Modo Zen',
        subtitle: `${data.challengeHighlights.quietest.emoji} ${data.challengeHighlights.quietest.name} (el más tranqui)`,
      });
    }
    if (data.stats.totalWater >= 10 || waterPct >= 25) {
      list.push({
        icon: '💧',
        title: 'La Máquina Corporativa',
        subtitle: `${data.stats.totalWater} Agüitas · pensando en el lunes`,
      });
    }
    if (data.autoBingo?.four_distinct) {
      list.push({
        icon: '⚡',
        title: 'Modo Licuadora',
        subtitle: 'Alguien mezcló 4+ tragos distintos',
      });
    }
    if (data.autoBingo?.five_same) {
      list.push({
        icon: '🎯',
        title: 'Fiel al Clásico',
        subtitle: 'Alguien clavó 5+ del mismo trago',
      });
    }
    if (list.length === 0) {
      list.push({
        icon: '🪩',
        title: 'Hermoso Grupo Humano',
        subtitle: 'Sobrevivimos otro año juntos',
      });
    }
    return list.slice(0, 4);
  }, [data, waterPct]);

  if (!data) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-6 text-white">
        <div className="text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
          <p className="font-mono text-xs text-white/60">Procesando datos de la noche...</p>
        </div>
      </main>
    );
  }

  const totalSlides = 6;
  const gradients = [
    'from-indigo-950 via-slate-950 to-sky-950',
    'from-fuchsia-950 via-purple-950 to-slate-950',
    'from-emerald-950 via-slate-950 to-teal-950',
    'from-amber-950 via-rose-950 to-slate-950',
    'from-sky-950 via-indigo-950 to-slate-950',
    'from-violet-950 via-fuchsia-950 to-slate-950',
  ];

  const nextSlide = () => setSlide((s) => Math.min(totalSlides - 1, s + 1));
  const prevSlide = () => setSlide((s) => Math.max(0, s - 1));

  return (
    <main
      className={`relative flex min-h-dvh flex-col justify-between overflow-hidden bg-gradient-to-br ${gradients[slide]} p-6 text-white transition-all duration-500`}
    >
      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800&family=JetBrains+Mono:wght@500;700&display=swap');
        .font-display {
          font-family: 'Bricolage Grotesque', system-ui, sans-serif;
        }
        .font-data {
          font-family: 'JetBrains Mono', ui-monospace, monospace;
        }
        @keyframes wrappedIn {
          from {
            opacity: 0;
            transform: translateY(18px) scale(0.98);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        .animate-wrapped {
          animation: wrappedIn 0.45s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
      `}</style>

      {/* Orbes animados de fondo estilo Spotify */}
      <div className="pointer-events-none absolute -left-20 top-16 h-64 w-64 animate-pulse rounded-full bg-fuchsia-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 bottom-20 h-72 w-72 animate-pulse rounded-full bg-sky-400/20 blur-3xl" />

      {/* Zonas táctiles izquierda/derecha */}
      <div className="absolute inset-y-20 left-0 z-10 w-1/3" onClick={prevSlide} />
      <div className="absolute inset-y-20 right-0 z-10 w-2/3" onClick={nextSlide} />

      {/* Header + Barras tipo Stories */}
      <header className="relative z-20">
        <div className="mb-4 flex gap-1.5">
          {Array.from({ length: totalSlides }).map((_, idx) => (
            <div key={idx} className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
              <div
                className={`h-full rounded-full bg-white transition-all duration-300 ${
                  idx <= slide ? 'w-full' : 'w-0'
                }`}
              />
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs text-white/70">
          <span className="font-data uppercase tracking-widest">BA WRAPPED 2026</span>
          <Link
            href={`/e/${token}${sim ? '?sim=1' : ''}`}
            className="rounded-full bg-white/15 px-3 py-1 font-medium text-white backdrop-blur-md hover:bg-white/25"
          >
            Cerrar ✕
          </Link>
        </div>
      </header>

      {/* Contenido de cada placa */}
      <section key={slide} className="animate-wrapped relative z-0 my-auto py-8">
        {slide === 0 && (
          <div>
            <p className="font-data text-xs uppercase tracking-widest text-sky-300">
              Entregable Final · FY26
            </p>
            <h1 className="font-display mt-3 text-4xl font-extrabold leading-[1.08] tracking-tight">
              Un año haciendo reportes.
            </h1>
            <p className="mt-4 text-lg text-white/80">
              Y terminamos haciendo uno de esto.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md">
                <p className="font-data text-[10px] uppercase text-white/60">BAs activos</p>
                <p className="font-display mt-1 text-3xl font-extrabold">
                  {data.stats.activeSessions}
                </p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md">
                <p className="font-data text-[10px] uppercase text-white/60">Promedio / BA</p>
                <p className="font-display mt-1 text-3xl font-extrabold">{avgPerPerson}</p>
              </div>
            </div>
          </div>
        )}

        {slide === 1 && (
          <div>
            <p className="font-data text-xs uppercase tracking-widest text-fuchsia-300">
              Identidad de la noche
            </p>
            <h1 className="font-display mt-3 text-4xl font-extrabold leading-tight">
              {data.event.current_identity_label}
            </h1>
            <p className="mt-4 text-base text-white/80">{data.event.current_identity_reason}</p>
            {topDrinks[0] && (
              <div className="mt-8 inline-flex items-center gap-3 rounded-2xl border border-fuchsia-300/30 bg-fuchsia-500/20 px-4 py-3">
                <span className="text-3xl">{topDrinks[0].icon}</span>
                <div>
                  <p className="font-data text-[10px] uppercase text-fuchsia-200">Trago rey</p>
                  <p className="font-display text-lg font-bold">
                    {topDrinks[0].name} ({topDrinks[0].pct}%)
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {slide === 2 && (
          <div>
            <p className="font-data text-xs uppercase tracking-widest text-emerald-300">
              Podio de la barra
            </p>
            <h1 className="font-display mt-2 text-3xl font-extrabold">Top 3 del equipo</h1>
            <div className="mt-6 space-y-4">
              {topDrinks.length > 0 ? (
                topDrinks.map((d, i) => (
                  <div
                    key={d.id}
                    className="rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-base font-bold">
                        #{i + 1} {d.icon} {d.name}
                      </span>
                      <span className="font-data text-sm font-bold text-emerald-300">
                        {d.count} ({d.pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400"
                        style={{ width: `${d.pct}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-white/60">Todavía no hay registros alcohólicos.</p>
              )}
            </div>
          </div>
        )}

        {slide === 3 && (
          <div>
            <p className="font-data text-xs uppercase tracking-widest text-amber-300">
              Insignias desbloqueadas
            </p>
            <h1 className="font-display mt-2 text-3xl font-extrabold">Premios de la noche</h1>
            <div className="mt-5 grid grid-cols-1 gap-2.5">
              {badges.map((b, i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-md"
                >
                  <span className="text-2xl">{b.icon}</span>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold text-white">{b.title}</p>
                    <p className="truncate text-xs text-white/75">{b.subtitle}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {slide === 4 && (
          <div>
            <p className="font-data text-xs uppercase tracking-widest text-sky-300">
              Tu paso por la fiesta
            </p>
            <h1 className="font-display mt-2 text-3xl font-extrabold">
              {ownSummary.total > 0
                ? `Cargaste ${ownSummary.total} registros`
                : 'Modo observador profesional'}
            </h1>
            <p className="mt-3 text-base text-white/80">
              {ownSummary.fav
                ? `Tu favorito de la noche fue ${ownSummary.fav.icon} ${ownSummary.fav.name}.`
                : 'Viniste a auditar los números del equipo.'}
            </p>
            <div className="mt-6 rounded-2xl border border-sky-300/30 bg-sky-500/15 p-4">
              <p className="font-data text-[10px] uppercase text-sky-200">Hidratación grupal</p>
              <p className="font-display mt-1 text-2xl font-extrabold">
                💧 {data.stats.totalWater} Agüitas ({waterPct}%)
              </p>
              <p className="mt-1 text-xs text-white/75">
                Alguien en este equipo está pensando en el lunes.
              </p>
            </div>
          </div>
        )}

        {slide === 5 && (
          <div>
            <p className="font-data text-xs uppercase tracking-widest text-fuchsia-300">
              Cierre oficial
            </p>
            <h1 className="font-display mt-3 text-4xl font-extrabold leading-tight">
              {data.stats.totalAlcoholic} tragos, {data.stats.totalWater} Agüitas.
            </h1>
            <p className="mt-4 text-base text-white/85">
              Bueno, chicos, les comparto el reporte consolidado. Cualquier cosa lo vemos el lunes.
            </p>
            <p className="font-data mt-8 text-xs text-white/50">
              Sacale screenshot a esta placa para compartirla 📸
            </p>
          </div>
        )}
      </section>

      {/* Footer de navegación */}
      <footer className="relative z-20 flex items-center justify-between gap-3">
        <button
          disabled={slide === 0}
          onClick={prevSlide}
          className="rounded-2xl bg-white/10 px-5 py-3 text-sm font-semibold backdrop-blur-md disabled:opacity-30"
        >
          ←
        </button>
        {slide < totalSlides - 1 ? (
          <button
            onClick={nextSlide}
            className="flex-1 rounded-2xl bg-white py-3 text-sm font-bold text-slate-950"
          >
            Siguiente →
          </button>
        ) : (
          <Link
            href={`/e/${token}${sim ? '?sim=1' : ''}`}
            className="flex-1 rounded-2xl bg-sky-400 py-3 text-center text-sm font-bold text-slate-950"
          >
            Volver a la fiesta
          </Link>
        )}
      </footer>
    </main>
  );
}
