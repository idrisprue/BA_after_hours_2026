'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';

interface Beverage {
  id: string;
  name: string;
  icon: string;
  is_alcoholic: boolean;
  is_water: boolean;
}

interface FeedItem {
  id: string;
  beverage_id: string;
  user_name: string | null;
  user_emoji: string | null;
  created_at: string;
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
  recentFeed: FeedItem[];
}

export default function WrappedPage() {
  const params = useParams<{ token: string }>();
  const searchParams = useSearchParams();
  const token = params.token;
  const sim = searchParams.get('sim') === '1';

  const [data, setData] = useState<EventPayload | null>(null);
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    const sid = localStorage.getItem('ba_after_hours_session_id') || '';
    const qs = new URLSearchParams({ token, sessionId: sid });
    if (sim) qs.set('sim', '1');
    fetch(`/api/event?${qs.toString()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setData(j));
  }, [token, sim]);

  const topDrink = useMemo(() => {
    if (!data) return null;
    const alcoholic = data.beverages
      .filter((b) => b.is_alcoholic)
      .map((b) => ({ ...b, count: data.stats.countsByBeverage[b.id] ?? 0 }))
      .sort((a, b) => b.count - a.count);
    return alcoholic[0] && alcoholic[0].count > 0 ? alcoholic[0] : null;
  }, [data]);

  const waterPct = useMemo(() => {
    if (!data) return 0;
    const total = data.stats.totalAlcoholic + data.stats.totalWater;
    return total > 0 ? Math.round((data.stats.totalWater / total) * 100) : 0;
  }, [data]);

  if (!data) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-6 text-white">
        <p className="text-xs text-white/60">Armando el BA Wrapped 2026...</p>
      </main>
    );
  }

  const slides = [
    {
      bg: 'from-indigo-950 via-slate-950 to-sky-950',
      tag: 'BA WRAPPED 2026',
      title: 'Un año haciendo reportes.',
      body: 'Y terminamos haciendo uno de esto.',
      stat: `${data.stats.activeSessions} BAs activos`,
    },
    {
      bg: 'from-fuchsia-950 via-slate-950 to-indigo-950',
      tag: 'NUESTRO ADN',
      title: data.event.current_identity_label,
      body: data.event.current_identity_reason,
      stat: topDrink ? `Trago rey: ${topDrink.icon} ${topDrink.name} (${topDrink.count})` : 'Sin trago líder aún',
    },
    {
      bg: 'from-sky-950 via-slate-950 to-emerald-950',
      tag: 'HIDRATACIÓN',
      title: `${data.stats.totalWater} Agüitas`,
      body: 'Excelente gestión de recursos. Alguien está pensando en el lunes.',
      stat: `${waterPct}% del total de registros`,
    },
    {
      bg: 'from-amber-950 via-slate-950 to-rose-950',
      tag: 'HERMOSO GRUPO HUMANO',
      title: `${data.stats.totalAlcoholic} tragos en total`,
      body: 'Bueno, chicos, les comparto el reporte consolidado. Cualquier cosa lo vemos el lunes.',
      stat: 'BA After Hours 2026',
    },
  ];

  const current = slides[slide];

  return (
    <main
      className={`flex min-h-dvh flex-col justify-between bg-gradient-to-br ${current.bg} p-6 text-white`}
    >
      {/* Barras de progreso tipo Stories */}
      <div>
        <div className="mb-4 flex gap-1.5">
          {slides.map((_, idx) => (
            <div
              key={idx}
              className={`h-1 flex-1 rounded-full ${idx <= slide ? 'bg-white' : 'bg-white/25'}`}
            />
          ))}
        </div>
        <div className="flex items-center justify-between text-xs text-white/60">
          <span className="font-mono uppercase tracking-widest">{current.tag}</span>
          <Link
            href={`/e/${token}${sim ? '?sim=1' : ''}`}
            className="rounded-full bg-white/10 px-3 py-1 text-white hover:bg-white/20"
          >
            Cerrar ✕
          </Link>
        </div>
      </div>

      {/* Contenido central */}
      <div className="my-auto py-10">
        <h1 className="text-4xl font-extrabold leading-tight tracking-tight">{current.title}</h1>
        <p className="mt-4 text-base text-white/80">{current.body}</p>
        <div className="mt-8 inline-block rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-semibold">
          {current.stat}
        </div>
      </div>

      {/* Controles */}
      <div className="flex items-center justify-between gap-3">
        <button
          disabled={slide === 0}
          onClick={() => setSlide((s) => Math.max(0, s - 1))}
          className="rounded-2xl bg-white/10 px-5 py-3 text-sm font-semibold disabled:opacity-30"
        >
          ← Anterior
        </button>
        {slide < slides.length - 1 ? (
          <button
            onClick={() => setSlide((s) => Math.min(slides.length - 1, s + 1))}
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
      </div>
    </main>
  );
}
