'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { getSupabaseBrowser } from '@/lib/supabase-browser';
import {
  AGUA_TACTICA_MESSAGES,
  getAmbienteState,
  getHourlySlot,
  getPhotoBanner,
  pickNextNonRepeating,
} from '@/lib/narrative';
import { getBuenosAiresTimeParts } from '@/lib/phases';

interface Beverage {
  id: string;
  slug: string;
  name: string;
  icon: string;
  is_alcoholic: boolean;
  is_water: boolean;
}

interface EventPayload {
  event: {
    id: string;
    name: string;
    timezone: string;
    official_start: string;
    h1_end: string;
    official_end: string;
    after_end: string;
    after_enabled: boolean;
    registration_open: boolean;
    current_identity_code: string;
    current_identity_label: string;
    current_identity_reason: string;
  };
  beverages: Beverage[];
  stats: {
    totalAlcoholic: number;
    totalWater: number;
    totalValid: number;
    activeSessions: number;
    countsByBeverage: Record<string, number>;
  };
  lastOwnRegistration: { id: string; beverage_id: string; created_at: string } | null;
  isSimulation: boolean;
  serverNow: string;
}

function getOrCreateSessionId(): string {
  const key = 'ba_after_hours_session_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}

export default function EventClient({
  token,
  simMode,
  simTimeIso,
}: {
  token: string;
  simMode: boolean;
  simTimeIso?: string;
}) {
  const [data, setData] = useState<EventPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Dynamic Island toast
  const [toast, setToast] = useState<{ text: string; sub?: string; canUndo?: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mensajes rotativos sin repetición consecutiva
  const [ambienteMsg, setAmbienteMsg] = useState<string>('');
  const [hourlyMsg, setHourlyMsg] = useState<string>('');
  const [photoMsg, setPhotoMsg] = useState<string>('');
  const lastWaterMsg = useRef<string | null>(null);
  const [now, setNow] = useState<Date>(() => (simTimeIso ? new Date(simTimeIso) : new Date()));

  const showToast = useCallback((text: string, sub?: string, canUndo = false) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text, sub, canUndo });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchState = useCallback(
    async (sid: string) => {
      const params = new URLSearchParams({ token, sessionId: sid });
      if (simMode) params.set('sim', '1');
      const res = await fetch(`/api/event?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || 'No se pudo cargar el evento.');
        return;
      }
      const payload: EventPayload = await res.json();
      setData(payload);
      setError(null);
    },
    [token, simMode]
  );

  useEffect(() => {
    const sid = getOrCreateSessionId();
    setSessionId(sid);
    fetchState(sid);
  }, [fetchState]);

  // Reloj en vivo (si no hay hora simulada fija)
  useEffect(() => {
    if (simTimeIso) {
      setNow(new Date(simTimeIso));
      return;
    }
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, [simTimeIso]);

  // Suscripción Realtime (sin polling redundante, pausada en pestaña oculta)
  useEffect(() => {
    if (!data?.event.id || !sessionId) return;
    const supabase = getSupabaseBrowser();
    if (!supabase) return;

    const channel = supabase
      .channel(`event-${data.event.id}-${simMode ? 'sim' : 'prod'}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'beverage_registrations', filter: `event_id=eq.${data.event.id}` },
        () => {
          if (document.visibilityState === 'visible') fetchState(sessionId);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'events', filter: `id=eq.${data.event.id}` },
        () => {
          if (document.visibilityState === 'visible') fetchState(sessionId);
        }
      )
      .subscribe();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') fetchState(sessionId);
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      supabase.removeChannel(channel);
    };
  }, [data?.event.id, sessionId, simMode, fetchState]);

  const ambiente = useMemo(
    () => getAmbienteState(data?.stats.totalAlcoholic ?? 0),
    [data?.stats.totalAlcoholic]
  );

  const hourly = useMemo(
    () => getHourlySlot(now, data?.event.timezone, data?.event.after_enabled),
    [now, data?.event.timezone, data?.event.after_enabled]
  );

  const photoBanner = useMemo(
    () => getPhotoBanner(now, data?.event.timezone),
    [now, data?.event.timezone]
  );

  // Rotación de mensajes cada 75s sin repetir consecutivamente
  useEffect(() => {
    const rotate = () => {
      setAmbienteMsg((prev) => pickNextNonRepeating(ambiente.messages, prev));
      setHourlyMsg((prev) =>
        hourly.isAfter ? hourly.messages[0] : pickNextNonRepeating(hourly.messages, prev)
      );
      if (photoBanner) {
        setPhotoMsg((prev) => pickNextNonRepeating(photoBanner.messages, prev));
      }
    };
    rotate();
    const id = setInterval(rotate, 75_000);
    return () => clearInterval(id);
  }, [ambiente, hourly, photoBanner]);

  async function handleRegister(bev: Beverage) {
    if (!data || !sessionId || busyId) return;
    if (!data.event.registration_open && !simMode) {
      showToast('Registro cerrado', 'El evento no acepta nuevos registros.');
      return;
    }

    setBusyId(bev.id);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(18);
    }

    try {
      const res = await fetch('/api/registrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventToken: token,
          beverageId: bev.id,
          sessionId,
          idempotencyKey: crypto.randomUUID(),
          isSimulation: simMode,
          simulatedNow: simTimeIso,
        }),
      });

      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        showToast('Ups', j.error || 'No se pudo registrar.');
      } else {
        if (bev.is_water) {
          const msg = pickNextNonRepeating(AGUA_TACTICA_MESSAGES, lastWaterMsg.current);
          lastWaterMsg.current = msg;
          showToast('💧 Agua táctica registrada', msg, true);
        } else {
          showToast(`${bev.icon} ${bev.name} sumado`, 'Registro anónimo guardado', true);
        }
        await fetchState(sessionId);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleUndo() {
    if (!data?.lastOwnRegistration || !sessionId) return;
    const res = await fetch('/api/registrations', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventToken: token,
        registrationId: data.lastOwnRegistration.id,
        sessionId,
        isSimulation: simMode,
      }),
    });
    if (res.ok) {
      showToast('Deshecho (-1)', 'Se revirtió tu último registro.');
      await fetchState(sessionId);
    }
  }

  // Distribución alcohólica para gráfico compacto
  const distribution = useMemo(() => {
    if (!data) return [];
    const total = data.stats.totalAlcoholic;
    if (total === 0) return [];
    return data.beverages
      .filter((b) => b.is_alcoholic)
      .map((b) => {
        const count = data.stats.countsByBeverage[b.id] ?? 0;
        return { ...b, count, pct: Math.round((count / total) * 100) };
      })
      .filter((b) => b.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [data]);

  if (error) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center p-6">
        <div className="glass-card w-full rounded-3xl p-6 text-center">
          <p className="text-base font-medium text-white">{error}</p>
          <Link href="/" className="mt-4 inline-block text-xs text-sky-300 underline">
            Volver al inicio
          </Link>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center p-6">
        <div className="glass-card rounded-full px-5 py-2.5 text-xs text-white/70">
          Cargando dashboard...
        </div>
      </main>
    );
  }

  const timeInfo = getBuenosAiresTimeParts(now, data.event.timezone);

  return (
    <main className="mx-auto max-w-md px-4 pb-16 pt-5">
      {/* Banner Modo Simulación */}
      {simMode && (
        <div className="mb-3 flex items-center justify-between rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs text-amber-200">
          <span>🧪 MODO SIMULACIÓN ({timeInfo.formatted}) — Datos aislados</span>
          <Link href="/admin" className="font-semibold underline">
            Admin
          </Link>
        </div>
      )}

      {/* Dynamic Island Toast */}
      {toast && (
        <div className="fixed left-1/2 top-4 z-50 w-[92%] max-w-sm -translate-x-1/2">
          <div className="animate-island glass-card flex items-center justify-between gap-3 rounded-full px-4 py-2.5 shadow-2xl">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{toast.text}</p>
              {toast.sub && <p className="truncate text-[11px] text-white/65">{toast.sub}</p>}
            </div>
            {toast.canUndo && (
              <button
                onClick={handleUndo}
                className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium text-white hover:bg-white/25"
              >
                Deshacer
              </button>
            )}
          </div>
        </div>
      )}

      {/* Header */}
      <header className="mb-4 flex items-start justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-white">{data.event.name}</h1>
          <p className="text-[11px] text-white/50">
            Porque evidentemente no sabemos juntarnos sin generar un dashboard.
          </p>
        </div>
        <span className="glass-card rounded-full px-2.5 py-1 text-[11px] font-medium text-sky-200">
          {timeInfo.formatted}
        </span>
      </header>

      {/* Evolución horaria */}
      <section className="glass-card mb-3 rounded-3xl p-4">
        <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-white/45">
          <span>{hourly.isAfter ? 'Extended Edition' : 'Estado horario'}</span>
          <span>{hourly.label} hs</span>
        </div>
        <h2 className="mt-1 text-base font-semibold text-white">{hourly.title}</h2>
        <p className="mt-0.5 text-xs text-white/70">{hourlyMsg || hourly.messages[0]}</p>
      </section>

      {/* Banner de Foto (exclusivamente por horario) */}
      {photoBanner && (
        <section className="mb-3 rounded-2xl border border-indigo-400/30 bg-indigo-500/15 px-4 py-3 text-xs text-indigo-100">
          {photoMsg || photoBanner.messages[0]}
        </section>
      )}

      {/* Ambiente del equipo (SIN barra de progreso ni metas visibles) */}
      <section className="glass-card mb-3 rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wider text-white/45">
            Ambiente del equipo
          </span>
          <span className="text-[11px] text-white/50">
            {data.stats.activeSessions} sesiones activas
          </span>
        </div>
        <h2 className="mt-1 text-lg font-semibold text-white">{ambiente.title}</h2>
        <p className="mt-0.5 text-xs text-white/75">{ambienteMsg || ambiente.messages[0]}</p>

        {/* Contadores grupales separados */}
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-white/45">Tragos del equipo</p>
            <p className="text-xl font-semibold text-white">{data.stats.totalAlcoholic}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-sky-300/75">Agua táctica</p>
            <p className="text-xl font-semibold text-sky-200">{data.stats.totalWater}</p>
          </div>
        </div>
      </section>

      {/* Grilla de bebidas (9 botones) */}
      <section className="mb-4">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-xs font-medium text-white/60">Sumar registro (1 tap)</span>
          {data.lastOwnRegistration && (
            <button
              onClick={handleUndo}
              className="text-xs text-white/55 underline decoration-white/25 underline-offset-4 hover:text-white"
            >
              Deshacer último (-1)
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {data.beverages.map((bev) => {
            const count = data.stats.countsByBeverage[bev.id] ?? 0;
            const isWater = bev.is_water;
            return (
              <button
                key={bev.id}
                disabled={busyId === bev.id || (!data.event.registration_open && !simMode)}
                onClick={() => handleRegister(bev)}
                className={`glass-card glass-btn flex items-center justify-between rounded-2xl px-3.5 py-3.5 text-left ${
                  isWater ? 'glass-water col-span-2' : ''
                } ${busyId === bev.id ? 'opacity-60' : ''}`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl leading-none">{bev.icon}</span>
                  <div>
                    <p className="text-sm font-medium text-white">{bev.name}</p>
                    {isWater && (
                      <p className="text-[10px] text-sky-200/80">Mantenimiento preventivo</p>
                    )}
                  </div>
                </div>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white/80">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Identidad Colectiva + Distribución */}
      <section className="glass-card mb-6 rounded-3xl p-4">
        <span className="text-[11px] uppercase tracking-wider text-white/45">
          Identidad colectiva
        </span>
        <h3 className="mt-1 text-base font-semibold text-white">
          {data.event.current_identity_label}
        </h3>
        <p className="mt-0.5 text-xs text-white/60">{data.event.current_identity_reason}</p>

        {distribution.length > 0 ? (
          <div className="mt-4 space-y-2">
            {distribution.slice(0, 5).map((item) => (
              <div key={item.id}>
                <div className="flex justify-between text-[11px] text-white/75">
                  <span>
                    {item.icon} {item.name}
                  </span>
                  <span>{item.pct}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-400"
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-white/45">Todavía no hay registros alcohólicos.</p>
        )}
      </section>

      {/* Footer discreto */}
      <footer className="flex items-center justify-between px-2 text-[11px] text-white/35">
        <span>Sesión anónima</span>
        <Link href="/admin" className="hover:text-white/65">
          Admin
        </Link>
      </footer>
    </main>
  );
}
