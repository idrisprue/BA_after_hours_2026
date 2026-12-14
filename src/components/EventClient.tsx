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

interface UserProfile {
  name: string;
  emoji: string;
  onboarded: boolean;
}

interface FeedItem {
  id: string;
  beverage_id: string;
  user_name: string | null;
  user_emoji: string | null;
  created_at: string;
}

const EMOJI_OPTIONS = ['🦊', '🦁', '🪩', '🍸', '🔥', '👽', '⚡', '🐼', '🦄', '🥂', '😎', '🧠'];
const PROFILE_STORAGE_KEY = 'ba_after_hours_profile_v2';

function getOrCreateSessionId(): string {
  const key = 'ba_after_hours_session_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}

function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        name: typeof parsed.name === 'string' ? parsed.name : '',
        emoji: typeof parsed.emoji === 'string' ? parsed.emoji : '🪩',
        onboarded: Boolean(parsed.onboarded),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { name: '', emoji: '🪩', onboarded: false };
}

function formatRelativeTime(iso: string, nowDate: Date): string {
  const diffSec = Math.max(0, Math.floor((nowDate.getTime() - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return 'recién';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  return `hace ${hrs} h`;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diffMin = Math.max(0, Math.ceil((targetMs - nowMs) / 60_000));
  if (diffMin === 0) return 'ahora';
  if (diffMin < 60) return `en ${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `en ${h}h ${m}m` : `en ${h}h`;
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

  // Perfil y Onboarding (3 pasos)
  const [profile, setProfile] = useState<UserProfile>({ name: '', emoji: '🪩', onboarded: true });
  const [draftName, setDraftName] = useState<string>('');
  const [draftEmoji, setDraftEmoji] = useState<string>('🪩');
  const [onboardingStep, setOnboardingStep] = useState<0 | 1 | 2 | 3>(0);

  // Upcoming Events desplegable
  const [agendaOpen, setAgendaOpen] = useState<boolean>(false);

  // Feed en vivo
  const [recentFeed, setRecentFeed] = useState<FeedItem[]>([]);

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

  const fetchFeed = useCallback(
    async (eventId: string) => {
      const supabase = getSupabaseBrowser();
      if (!supabase) return;
      const { data: rows } = await supabase
        .from('beverage_registrations')
        .select('id, beverage_id, user_name, user_emoji, created_at')
        .eq('event_id', eventId)
        .eq('is_simulation', simMode)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(8);
      if (rows) setRecentFeed(rows);
    },
    [simMode]
  );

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
      fetchFeed(payload.event.id);
    },
    [token, simMode, fetchFeed]
  );

  useEffect(() => {
    const sid = getOrCreateSessionId();
    setSessionId(sid);
    fetchState(sid);

    const saved = loadProfile();
    setProfile(saved);
    setDraftName(saved.name);
    setDraftEmoji(saved.emoji);
    if (!saved.onboarded) {
      setOnboardingStep(1);
    }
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

  // Suscripción Realtime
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

  function saveProfileAndAdvance(nextStep: 0 | 2 | 3) {
    const cleanName = draftName.trim().slice(0, 24) || 'BA Anónimo';
    const nextProfile: UserProfile = {
      name: cleanName,
      emoji: draftEmoji || '🪩',
      onboarded: nextStep === 0 ? true : profile.onboarded,
    };
    setProfile(nextProfile);
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
    setOnboardingStep(nextStep);
  }

  function finishOnboarding() {
    const cleanName = (draftName || profile.name).trim().slice(0, 24) || 'BA Anónimo';
    const nextProfile: UserProfile = {
      name: cleanName,
      emoji: draftEmoji || profile.emoji || '🪩',
      onboarded: true,
    };
    setProfile(nextProfile);
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
    setOnboardingStep(0);
  }

  async function handleRegister(bev: Beverage, closeOnboardingAfter = false) {
    if (!data || !sessionId || busyId) return;
    if (!data.event.registration_open && !simMode) {
      showToast('Registro cerrado', 'El evento no acepta nuevos registros.');
      return;
    }

    const activeName = (draftName || profile.name).trim().slice(0, 24) || null;
    const activeEmoji = draftEmoji || profile.emoji || '🪩';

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
          userName: activeName,
          userEmoji: activeEmoji,
        }),
      });

      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        showToast('Ups', j.error || 'No se pudo registrar.');
      } else {
        if (closeOnboardingAfter) finishOnboarding();
        if (bev.is_water) {
          const msg = pickNextNonRepeating(AGUA_TACTICA_MESSAGES, lastWaterMsg.current);
          lastWaterMsg.current = msg;
          showToast('💧 Agua táctica registrada', msg, true);
        } else {
          const who = activeName ? `${activeEmoji} ${activeName}` : 'Sumado al equipo';
          showToast(`${bev.icon} +1 ${bev.name}`, who, true);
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

  // Mapa rápido de bebidas por ID para el feed
  const beverageMap = useMemo(() => {
    const map = new Map<string, Beverage>();
    for (const b of data?.beverages ?? []) map.set(b.id, b);
    return map;
  }, [data?.beverages]);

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

  // Upcoming Events compacto basado en timestamps del evento
  const upcomingItems = useMemo(() => {
    if (!data) return [];
    const nowMs = now.getTime();
    const h1Ms = new Date(data.event.h1_end).getTime();
    const officialEndMs = new Date(data.event.official_end).getTime();
    const oooMs = officialEndMs - 60 * 60 * 1000; // 00:00 (1h antes del cierre oficial)

    const items = [
      { id: 'h1', time: '22:00', title: 'H1 Business Review', targetMs: h1Ms },
      { id: 'ooo', time: '00:00', title: 'Out of office (OOO)', targetMs: oooMs },
      { id: 'wrapped', time: '01:00', title: 'BA Wrapped 2026', targetMs: officialEndMs },
    ];

    return items.map((item) => {
      const diff = item.targetMs - nowMs;
      let status: 'Próximo' | 'Disponible' | 'Completado' = 'Próximo';
      if (diff <= 0 && diff > -60 * 60 * 1000) status = 'Disponible';
      else if (diff <= -60 * 60 * 1000) status = 'Completado';
      return { ...item, status, countdown: diff > 0 ? formatCountdown(item.targetMs, nowMs) : null };
    });
  }, [data, now]);

  const nextMilestone = useMemo(() => {
    return (
      upcomingItems.find((i) => i.status === 'Próximo') ||
      upcomingItems.find((i) => i.status === 'Disponible') ||
      upcomingItems[upcomingItems.length - 1]
    );
  }, [upcomingItems]);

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
    <main className="mx-auto max-w-md px-4 pb-16 pt-4">
      {/* Banner Modo Simulación */}
      {simMode && (
        <div className="mb-3 flex items-center justify-between rounded-2xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-[11px] text-amber-200">
          <span>🧪 SIMULACIÓN ({timeInfo.formatted}) — Datos aislados</span>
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

      {/* Modal de Onboarding Interactivo (3 pasos) */}
      {onboardingStep > 0 && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-md sm:items-center">
          <div className="glass-card w-full max-w-md rounded-3xl border border-white/15 bg-slate-950/90 p-5 shadow-2xl">
            {/* Indicador de pasos */}
            <div className="mb-4 flex items-center justify-between">
              <div className="flex gap-1.5">
                {[1, 2, 3].map((step) => (
                  <span
                    key={step}
                    className={`h-1.5 rounded-full transition-all ${
                      onboardingStep === step ? 'w-6 bg-sky-400' : 'w-2 bg-white/20'
                    }`}
                  />
                ))}
              </div>
              {profile.onboarded && (
                <button
                  onClick={() => setOnboardingStep(0)}
                  className="text-xs text-white/50 hover:text-white"
                >
                  Cerrar ✕
                </button>
              )}
            </div>

            {onboardingStep === 1 && (
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-sky-300">
                  Check-in de la fiesta
                </p>
                <h2 className="mt-1 text-xl font-bold text-white">¿Quién sos hoy?</h2>
                <p className="mt-1 text-xs text-white/65">
                  Elegí tu apodo y un emoji para aparecer en el feed en vivo. Sin contraseñas.
                </p>

                <div className="mt-4">
                  <label className="text-[11px] text-white/60">Tu nombre o apodo</label>
                  <input
                    type="text"
                    maxLength={24}
                    placeholder="Ej: Sofi, Fede, La Máquina..."
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="mt-1 w-full rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <div className="mt-4">
                  <label className="text-[11px] text-white/60">Elegí tu emoji</label>
                  <div className="mt-1.5 grid grid-cols-6 gap-2">
                    {EMOJI_OPTIONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setDraftEmoji(em)}
                        className={`flex h-10 items-center justify-center rounded-xl text-xl transition ${
                          draftEmoji === em
                            ? 'bg-sky-500/30 ring-2 ring-sky-400'
                            : 'bg-white/5 hover:bg-white/10'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => saveProfileAndAdvance(profile.onboarded ? 0 : 2)}
                  disabled={!draftName.trim()}
                  className="mt-5 w-full rounded-2xl bg-sky-500 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
                >
                  {profile.onboarded ? 'Guardar cambios' : 'Siguiente →'}
                </button>
              </div>
            )}

            {onboardingStep === 2 && (
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-sky-300">
                  Cómo funciona (en 15 seg)
                </p>
                <h2 className="mt-1 text-xl font-bold text-white">
                  Bienvenida/o, {draftEmoji} {draftName || profile.name}
                </h2>

                <ul className="mt-4 space-y-3 text-xs text-white/80">
                  <li className="flex items-start gap-3 rounded-2xl bg-white/5 p-3">
                    <span className="text-lg leading-none">🍸</span>
                    <span>
                      <strong className="text-white">Sumá cada trago:</strong> tocás lo que estás
                      tomando y suma +1 en tiempo real al tablero del equipo.
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl bg-white/5 p-3">
                    <span className="text-lg leading-none">💧</span>
                    <span>
                      <strong className="text-white">Agua táctica:</strong> cuenta para el
                      mantenimiento preventivo, <em>no</em> suma al contador de alcohol.
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl bg-white/5 p-3">
                    <span className="text-lg leading-none">✨</span>
                    <span>
                      <strong className="text-white">Identidad colectiva:</strong> a partir de 10
                      tragos del equipo se revela la personalidad de la noche.
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl bg-white/5 p-3">
                    <span className="text-lg leading-none">📊</span>
                    <span>
                      <strong className="text-white">BA Wrapped 2026:</strong> todo lo que sumemos
                      arma el reporte final del equipo a la 01:00.
                    </span>
                  </li>
                </ul>

                <button
                  onClick={() => (profile.onboarded ? setOnboardingStep(0) : setOnboardingStep(3))}
                  className="mt-5 w-full rounded-2xl bg-sky-500 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
                >
                  {profile.onboarded ? '¡Entendido!' : '¡Entendido, vamos! →'}
                </button>
              </div>
            )}

            {onboardingStep === 3 && (
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-sky-300">
                  Último paso
                </p>
                <h2 className="mt-1 text-xl font-bold text-white">¿Ya tenés algo en la mano?</h2>
                <p className="mt-1 text-xs text-white/65">
                  Tocá tu primer trago para sumarlo al feed en vivo ahora mismo.
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  {data.beverages.slice(0, 6).map((bev) => (
                    <button
                      key={bev.id}
                      disabled={busyId === bev.id}
                      onClick={() => handleRegister(bev, true)}
                      className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5 text-left text-xs font-medium text-white hover:bg-white/15"
                    >
                      <span className="text-lg">{bev.icon}</span>
                      <span className="truncate">{bev.name}</span>
                    </button>
                  ))}
                </div>

                <button
                  onClick={finishOnboarding}
                  className="mt-4 w-full py-2 text-center text-xs text-white/55 underline underline-offset-4 hover:text-white"
                >
                  Todavía no, solo quiero chusmear
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Header limpio con perfil y ayuda */}
      <header className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-base font-bold tracking-tight text-white">
            {data.event.name}
          </h1>
          <p className="text-[11px] text-white/45">{timeInfo.formatted} hs · {hourly.title}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={() => {
              setDraftName(profile.name);
              setDraftEmoji(profile.emoji);
              setOnboardingStep(1);
            }}
            className="glass-card flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white/90 hover:bg-white/15"
            title="Editar tu nombre y emoji"
          >
            <span>{profile.emoji || '🪩'}</span>
            <span className="max-w-[84px] truncate">{profile.name || 'Elegir nombre'}</span>
          </button>

          <button
            onClick={() => setOnboardingStep(2)}
            className="glass-card flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white/70 hover:bg-white/15 hover:text-white"
            aria-label="Cómo funciona"
            title="Cómo funciona"
          >
            ?
          </button>
        </div>
      </header>

      {/* Upcoming Events — Píldora compacta de 1 línea desplegable */}
      {nextMilestone && (
        <section className="mb-4">
          <button
            onClick={() => setAgendaOpen((o) => !o)}
            className="glass-card flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left transition hover:bg-white/10"
          >
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <span className="shrink-0">📅</span>
              <span className="truncate text-white/85">
                <strong className="font-semibold text-white">{nextMilestone.time}</strong> ·{' '}
                {nextMilestone.title}
              </span>
            </div>
            <div className="ml-2 flex shrink-0 items-center gap-1.5 text-[11px] text-sky-300">
              <span>{nextMilestone.countdown || nextMilestone.status}</span>
              <span className="text-white/45">{agendaOpen ? '▴' : '▾'}</span>
            </div>
          </button>

          {agendaOpen && (
            <div className="glass-card mt-1.5 space-y-2 rounded-2xl p-3 text-xs">
              {upcomingItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-white/50">{item.time}</span>
                    <span className="text-white/90">{item.title}</span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      item.status === 'Disponible'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : item.status === 'Completado'
                        ? 'bg-white/10 text-white/45'
                        : 'bg-sky-500/15 text-sky-300'
                    }`}
                  >
                    {item.countdown || item.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Banner de Foto (solo por horario) */}
      {photoBanner && (
        <section className="mb-4 rounded-2xl border border-indigo-400/30 bg-indigo-500/15 px-4 py-3 text-xs text-indigo-100">
          {photoMsg || photoBanner.messages[0]}
        </section>
      )}

      {/* NIVEL 1 — FOCO PRINCIPAL: Ambiente + Identidad Colectiva */}
      <section className="glass-card mb-5 rounded-3xl p-5">
        <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-white/45">
          <span>Ambiente del equipo</span>
          <span>{data.stats.activeSessions} activos</span>
        </div>

        <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white">{ambiente.title}</h2>
        <p className="mt-1 text-sm text-white/75">{ambienteMsg || ambiente.messages[0]}</p>

        {/* Identidad integrada con menor peso que el hero */}
        <div className="mt-4 rounded-2xl bg-white/5 px-3.5 py-2.5">
          <p className="text-[10px] uppercase tracking-wider text-sky-300/80">
            Identidad de la noche
          </p>
          <p className="mt-0.5 text-sm font-semibold text-white">
            {data.event.current_identity_label}
          </p>
          <p className="text-[11px] text-white/55">{data.event.current_identity_reason}</p>
        </div>

        {/* Contadores limpios */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-3">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-white/45">Tragos del equipo</p>
            <p className="text-2xl font-bold text-white">{data.stats.totalAlcoholic}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-sky-300/75">Agua táctica</p>
            <p className="text-2xl font-bold text-sky-200">{data.stats.totalWater}</p>
          </div>
        </div>
      </section>

      {/* NIVEL 2 — ACCIÓN PRINCIPAL (zona del pulgar) */}
      <section className="mb-6">
        <div className="mb-2.5 flex items-end justify-between px-1">
          <div>
            <h3 className="text-sm font-semibold text-white">¿Qué estás tomando?</h3>
            <p className="text-[11px] text-white/50">Tocá una opción para sumar +1</p>
          </div>
          {data.lastOwnRegistration && (
            <button
              onClick={handleUndo}
              className="text-xs text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white"
            >
              Deshacer (-1)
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
                className={`glass-card glass-btn flex items-center justify-between rounded-2xl px-3.5 py-3.5 text-left transition active:scale-[0.98] ${
                  isWater ? 'glass-water col-span-2' : ''
                } ${busyId === bev.id ? 'opacity-60' : ''}`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="text-2xl leading-none">{bev.icon}</span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{bev.name}</p>
                    <p className="text-[10px] text-white/50">
                      {isWater ? 'Hidratación · no suma alcohol' : '+1 al equipo'}
                    </p>
                  </div>
                </div>
                <span className="ml-2 shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white/85">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* NIVEL 3 — CONTEXTO SECUNDARIO: Feed en vivo + Distribución */}
      <section className="glass-card mb-4 rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-white/45">
            En vivo
          </span>
          <span className="text-[10px] text-white/40">{hourlyMsg || hourly.messages[0]}</span>
        </div>

        {recentFeed.length > 0 ? (
          <ul className="space-y-2">
            {recentFeed.map((item) => {
              const bev = beverageMap.get(item.beverage_id);
              const who = item.user_name
                ? `${item.user_emoji || '🪩'} ${item.user_name}`
                : 'Alguien del equipo';
              return (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-xs text-white/75"
                >
                  <span className="truncate">
                    <strong className="font-medium text-white/95">{who}</strong> sumó{' '}
                    {bev ? `${bev.icon} ${bev.name}` : 'un trago'}
                  </span>
                  <span className="shrink-0 text-[10px] text-white/40">
                    {formatRelativeTime(item.created_at, now)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs text-white/40">Todavía nadie cargó nada. ¡Rompé el hielo!</p>
        )}
      </section>

      {/* Distribución compacta */}
      {distribution.length > 0 && (
        <section className="glass-card mb-6 rounded-3xl p-4">
          <span className="text-[11px] font-medium uppercase tracking-wider text-white/45">
            Market share de la noche
          </span>
          <div className="mt-3 space-y-2">
            {distribution.slice(0, 5).map((item) => (
              <div key={item.id}>
                <div className="flex justify-between text-[11px] text-white/70">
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
        </section>
      )}

      {/* Footer discreto */}
      <footer className="flex items-center justify-between px-2 text-[11px] text-white/35">
        <span>BA After Hours 2026</span>
        <Link href="/admin" className="hover:text-white/65">
          Admin
        </Link>
      </footer>
    </main>
  );
}
