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

interface FeedItem {
  id: string;
  beverage_id: string;
  user_name: string | null;
  user_emoji: string | null;
  created_at: string;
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
    bingo_state?: Record<string, unknown>;
  };
  beverages: Beverage[];
  stats: {
    totalAlcoholic: number;
    totalWater: number;
    totalValid: number;
    activeSessions: number;
    countsByBeverage: Record<string, number>;
  };
  ownCountsByBeverage: Record<string, number>;
  topDrinkers?: { name: string; emoji: string; count: number }[];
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
  recentFeed: FeedItem[];
  lastOwnRegistration: { id: string; beverage_id: string; created_at: string } | null;
  isSimulation: boolean;
  serverNow: string;
}

interface UserProfile {
  name: string;
  emoji: string;
  onboarded: boolean;
}

const EMOJI_OPTIONS = ['🪩', '🥂', '🔥', '⚡', '😎', '🧠', '📊', '💻', '✨', '🎧', '🚀', '🧉'];
const PROFILE_STORAGE_KEY = 'ba_after_hours_profile_v2';

const BINGO_CELLS = [
  { id: 'five_same', label: 'Alguien llegó a 5 del mismo trago', auto: true },
  { id: 'stays_here', label: 'Alguien tiró un "esto queda acá"', auto: false },
  { id: 'ten_waters', label: '10+ Agüitas del equipo', auto: true },
  { id: 'emotional_toast', label: 'Discurso emotivo o brindis espontáneo', auto: false },
  { id: 'cmg_moment', label: 'Alguien se olvidó qué estaba contando', auto: false },
  { id: 'spilled_drink', label: 'Se cayó un vaso o se volcó un trago', auto: false },
  { id: 'zero_alcohol', label: 'Alguien tomó solo Agüita', auto: true },
  { id: 'leaving_in_10', label: 'Dijo "en 10 me voy" y sigue ahí', auto: false },
  { id: 'four_distinct', label: 'Alguien probó 4+ tragos distintos', auto: true },
] as const;

const BINGO_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const MEDALS = ['🥇', '🥈', '🥉'];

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
  if (mins < 60) return `hace ${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `hace ${hrs}h`;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diffMin = Math.max(0, Math.ceil((targetMs - nowMs) / 60_000));
  if (diffMin === 0) return 'ahora';
  if (diffMin < 60) return `en ${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `en ${h}h ${m}m` : `en ${h}h`;
}

function getPersonalIdentity(
  ownCounts: Record<string, number>,
  beverages: Beverage[]
): { label: string; detail: string } {
  let total = 0;
  let water = 0;
  let topBev: Beverage | null = null;
  let topCount = 0;
  let distinctAlcoholic = 0;

  for (const b of beverages) {
    const c = ownCounts[b.id] ?? 0;
    if (c <= 0) continue;
    total += c;
    if (b.is_water) {
      water += c;
    } else if (b.is_alcoholic) {
      distinctAlcoholic += 1;
      if (c > topCount) {
        topCount = c;
        topBev = b;
      }
    }
  }

  if (total === 0) {
    return { label: 'Recién llegando', detail: 'Sumá tu primer trago para definir tu perfil' };
  }
  if (total === 1) {
    return { label: 'Calentando motores', detail: '1 registro cargado esta noche' };
  }
  if (water / total >= 0.5) {
    return { label: '💧 Modo hidratación', detail: `${water} de ${total} registros son Agüita` };
  }
  const alcoholicTotal = total - water;
  if (topBev && alcoholicTotal > 0 && topCount / alcoholicTotal >= 0.6) {
    return {
      label: `${topBev.icon} Team ${topBev.name}`,
      detail: `Fiel a tu elección (${topCount} de ${alcoholicTotal})`,
    };
  }
  if (distinctAlcoholic >= 3) {
    return { label: '⚡ Todoterreno', detail: `${distinctAlcoholic} tragos distintos en la noche` };
  }
  return { label: '🥂 En ritmo', detail: `${total} registros cargados` };
}

function getHourlyEventAlert(
  hour: number,
  highlights: EventPayload['challengeHighlights'],
  simMode: boolean,
  isAfterMode: boolean
): { id: number; badge: string; lines: string[] } | null {
  if (isAfterMode) return null;

  const effectiveHour = simMode && ![20, 21, 22, 23, 0].includes(hour) ? 23 : hour;

  if (effectiveHour === 20) {
    return {
      id: 20,
      badge: '📸 Evento de las 20:00',
      lines: ['Arranque oficial: júntense para la foto grupal antes de que empiece el caos.'],
    };
  }
  if (effectiveHour === 21) {
    return {
      id: 21,
      badge: '🥂 Evento de las 21:00',
      lines: ['Brindis de equipo: chocá vaso con alguien con quien todavía no hablaste hoy.'],
    };
  }
  if (effectiveHour === 22) {
    return {
      id: 22,
      badge: '📊 Evento de las 22:00 · H1 Review',
      lines: ['Mitad de la noche: miren el Market Share y la identidad que viene ganando el equipo.'],
    };
  }
  if (effectiveHour === 23) {
    const lines: string[] = [];
    if (highlights?.leader) {
      lines.push(
        `💧 ${highlights.leader.emoji} ${highlights.leader.name} lidera la noche (${highlights.leader.count}): le toca una Agüita obligatoria.`
      );
    }
    if (highlights?.quietest && highlights.quietest.name !== highlights.leader?.name) {
      lines.push(
        `🥃 ${highlights.quietest.emoji} ${highlights.quietest.name} viene muy tranqui: le toca un shot para ponerse al día.`
      );
    }
    if (lines.length === 0) {
      lines.push('Ronda de las 23:00: el que menos cargó elige el próximo tema o se suma un trago.');
    }
    return { id: 23, badge: '🚨 Desafío de las 23:00', lines };
  }
  if (effectiveHour === 0) {
    return {
      id: 0,
      badge: '💧 Evento de las 00:00',
      lines: ['Pausa de hidratación: ronda de Agüita para todo el equipo antes del cierre oficial.'],
    };
  }
  return null;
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

  // Upcoming Events, alertas horarias y banner After
  const [agendaOpen, setAgendaOpen] = useState<boolean>(false);
  const [dismissedHourId, setDismissedHourId] = useState<number | null>(null);
  const [afterBannerDismissed, setAfterBannerDismissed] = useState<boolean>(false);

  // Alerta flotante de Bingo (dura 5 minutos)
  const [bingoFloatingAlert, setBingoFloatingAlert] = useState<{
    title: string;
    body: string;
    isFull: boolean;
  } | null>(null);
  const prevBingoRef = useRef<{ lineIndices: number[]; full: boolean; initialized: boolean }>({
    lineIndices: [],
    full: false,
    initialized: false,
  });
  const bingoAlertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Dynamic Island toast
  const [toast, setToast] = useState<{ text: string; sub?: string; canUndo?: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mensajes rotativos
  const [ambienteMsg, setAmbienteMsg] = useState<string>('');
  const [hourlyMsg, setHourlyMsg] = useState<string>('');
  const [photoMsg, setPhotoMsg] = useState<string>('');
  const lastWaterMsg = useRef<string | null>(null);
  const [now, setNow] = useState<Date>(() => (simTimeIso ? new Date(simTimeIso) : new Date()));

  useEffect(() => {
    if (onboardingStep > 0) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [onboardingStep]);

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

    const saved = loadProfile();
    setProfile(saved);
    setDraftName(saved.name);
    setDraftEmoji(saved.emoji);
    if (!saved.onboarded) {
      setOnboardingStep(1);
    }
  }, [fetchState]);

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
    const cleanName = draftName.trim().slice(0, 24) || 'BA';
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
    const cleanName = (draftName || profile.name).trim().slice(0, 24) || 'BA';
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
          showToast('💧 +1 Agüita', msg, true);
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

  async function toggleBingoCell(cellId: string, nextChecked: boolean) {
    const res = await fetch('/api/bingo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventToken: token, cellId, checked: nextChecked }),
    });
    if (res.ok && sessionId) {
      await fetchState(sessionId);
    }
  }

  const beverageMap = useMemo(() => {
    const map = new Map<string, Beverage>();
    for (const b of data?.beverages ?? []) map.set(b.id, b);
    return map;
  }, [data?.beverages]);

  const personalIdentity = useMemo(
    () => getPersonalIdentity(data?.ownCountsByBeverage ?? {}, data?.beverages ?? []),
    [data?.ownCountsByBeverage, data?.beverages]
  );

  // Estado combinado del Bingo
  const bingoResolved = useMemo(() => {
    const manual = data?.event.bingo_state ?? {};
    const auto = data?.autoBingo ?? {
      five_same: false,
      ten_waters: false,
      zero_alcohol: false,
      four_distinct: false,
    };

    const checked = BINGO_CELLS.map((cell) => {
      if (cell.auto) {
        return Boolean(auto[cell.id as keyof typeof auto]);
      }
      return Boolean(manual[cell.id]);
    });

    const completedLineIndices = BINGO_LINES.map((line, idx) =>
      line.every((cellIdx) => checked[cellIdx]) ? idx : -1
    ).filter((idx) => idx !== -1);
    const completedLines = completedLineIndices.length;
    const isFullBingo = checked.every(Boolean);

    return { checked, completedLines, completedLineIndices, isFullBingo };
  }, [data?.event.bingo_state, data?.autoBingo]);

  // Disparar alerta global flotante arriba por 5 minutos al completar línea o Bingo
  useEffect(() => {
    if (!data) return;
    const prev = prevBingoRef.current;

    const triggerBanner = (title: string, body: string, isFull: boolean) => {
      if (bingoAlertTimer.current) clearTimeout(bingoAlertTimer.current);
      setBingoFloatingAlert({ title, body, isFull });
      bingoAlertTimer.current = setTimeout(() => {
        setBingoFloatingAlert(null);
      }, 5 * 60 * 1000);
    };

    if (!prev.initialized) {
      prevBingoRef.current = {
        lineIndices: bingoResolved.completedLineIndices,
        full: bingoResolved.isFullBingo,
        initialized: true,
      };
      if (bingoResolved.isFullBingo) {
        triggerBanner('🏆 ¡BINGO COMPLETO!', 'Shot obligatorio para todo el equipo.', true);
      } else if (bingoResolved.completedLines > 0) {
        triggerBanner(
          `🚨 ¡LÍNEA EN EL BINGO! (${bingoResolved.completedLines})`,
          'Brindis grupal obligatorio.',
          false
        );
      }
      return;
    }

    const hasNewLine = bingoResolved.completedLineIndices.some(
      (idx) => !prev.lineIndices.includes(idx)
    );

    if (bingoResolved.isFullBingo && !prev.full) {
      triggerBanner('🏆 ¡BINGO COMPLETO!', 'Shot obligatorio para todo el equipo.', true);
    } else if (hasNewLine) {
      triggerBanner(
        `🚨 ¡LÍNEA EN EL BINGO! (${bingoResolved.completedLines})`,
        'Brindis grupal obligatorio.',
        false
      );
    }

    prevBingoRef.current = {
      lineIndices: bingoResolved.completedLineIndices,
      full: bingoResolved.isFullBingo,
      initialized: true,
    };
  }, [data, bingoResolved]);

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

  const upcomingItems = useMemo(() => {
    if (!data) return [];
    const nowMs = now.getTime();
    const h1Ms = new Date(data.event.h1_end).getTime();
    const officialEndMs = new Date(data.event.official_end).getTime();
    const oooMs = officialEndMs - 60 * 60 * 1000;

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
  const currentHour = parseInt(timeInfo.formatted.split(':')[0] || '0', 10);
  const isAfterMode =
    data.event.after_enabled && now.getTime() >= new Date(data.event.official_end).getTime();

  const hourlyAlert = getHourlyEventAlert(
    currentHour,
    data.challengeHighlights,
    simMode,
    isAfterMode
  );
  const showHourlyAlert = hourlyAlert !== null && dismissedHourId !== hourlyAlert.id;

  const wrappedAvailable = simMode || isAfterMode;
  const topDrinkers = data.topDrinkers ?? [];
  const customBingoLabels = data.event.bingo_state?.custom_labels as
    | Record<string, string>
    | undefined;

  return (
    <main
      className={`ba-app mx-auto min-h-dvh max-w-md px-4 pb-16 pt-4 transition-colors duration-700 ${
        isAfterMode
          ? 'bg-[radial-gradient(ellipse_at_top,_rgba(217,70,239,0.22),_transparent_55%),radial-gradient(ellipse_at_bottom,_rgba(139,92,246,0.2),_transparent_55%)]'
          : ''
      }`}
    >
      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=JetBrains+Mono:wght@500;600&display=swap');
        .font-display {
          font-family: 'Bricolage Grotesque', system-ui, sans-serif;
        }
        .font-data {
          font-family: 'JetBrains Mono', ui-monospace, monospace;
        }
      `}</style>

      {/* ALERTA FLOTANTE GLOBAL DE BINGO (se queda arriba 5 minutos) */}
      {bingoFloatingAlert && (
        <div className="sticky top-3 z-40 mb-3">
          <div
            className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-xl ${
              bingoFloatingAlert.isFull
                ? 'border-amber-400/70 bg-amber-500/25 text-amber-50 shadow-[0_0_24px_rgba(251,191,36,0.35)]'
                : 'border-emerald-400/70 bg-emerald-500/25 text-emerald-50 shadow-[0_0_24px_rgba(52,211,153,0.35)]'
            }`}
          >
            <div>
              <p className="font-display text-sm font-extrabold tracking-tight">
                {bingoFloatingAlert.title}
              </p>
              <p className="mt-0.5 text-xs opacity-90">{bingoFloatingAlert.body}</p>
            </div>
            <button
              onClick={() => setBingoFloatingAlert(null)}
              className="shrink-0 rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-semibold text-white/80 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Banner Modo Simulación */}
      {simMode && (
        <div className="font-data mb-3 flex items-center justify-between rounded-2xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-[11px] text-amber-200">
          <span>🧪 SIM ({timeInfo.formatted})</span>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="glass-card max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/15 bg-slate-950/95 p-5 shadow-2xl">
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
                <p className="font-data text-[10px] uppercase tracking-widest text-sky-300">
                  BA After Hours 2026
                </p>
                <h2 className="font-display mt-1 text-2xl font-bold text-white">
                  Sumate a esta fiesta
                </h2>
                <p className="mt-1 text-xs text-white/65">
                  Poné tu nombre o apodo y elegí un emoji para aparecer en el tablero.
                </p>

                <div className="mt-4">
                  <label className="text-[11px] text-white/60">Nombre o apodo</label>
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
                <p className="font-data text-[10px] uppercase tracking-widest text-sky-300">
                  Cómo funciona
                </p>
                <h2 className="font-display mt-1 text-2xl font-bold text-white">
                  ¡Adentro, {draftEmoji} {draftName || profile.name}!
                </h2>

                <ul className="mt-4 space-y-2 text-xs text-white/80">
                  <li className="flex items-start gap-3 rounded-2xl bg-white/5 p-2.5">
                    <span className="text-base leading-none">🍸</span>
                    <span>
                      <strong className="text-white">Tablero en vivo:</strong> cada trago actualiza
                      las métricas del equipo al instante.
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl bg-white/5 p-2.5">
                    <span className="text-base leading-none">💧</span>
                    <span>
                      <strong className="text-white">Agüita:</strong> no suma alcohol, pero suma
                      hidratación al equipo.
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl bg-white/5 p-2.5">
                    <span className="text-base leading-none">🎯</span>
                    <span>
                      <strong className="text-white">Bingo BA:</strong> tildá en vivo lo que pase
                      (las de ⚡ se completan solas). Línea = brindis; cartón lleno = shot.
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl bg-white/5 p-2.5">
                    <span className="text-base leading-none">✨</span>
                    <span>
                      <strong className="text-white">Identidad en evolución:</strong> el dashboard
                      clasifica al grupo y a vos según lo que tomen.
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl bg-white/5 p-2.5">
                    <span className="text-base leading-none">📊</span>
                    <span>
                      <strong className="text-white">BA Wrapped 2026:</strong> a la 01:00 se
                      desbloquea el resumen final de la noche.
                    </span>
                  </li>
                </ul>

                <button
                  onClick={() => (profile.onboarded ? setOnboardingStep(0) : setOnboardingStep(3))}
                  className="mt-5 w-full rounded-2xl bg-sky-500 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
                >
                  {profile.onboarded ? '¡Entendido!' : '¡Vamos! →'}
                </button>
              </div>
            )}

            {onboardingStep === 3 && (
              <div>
                <p className="font-data text-[10px] uppercase tracking-widest text-sky-300">
                  Primer registro
                </p>
                <h2 className="font-display mt-1 text-2xl font-bold text-white">
                  ¿Ya tenés algo en la mano?
                </h2>
                <p className="mt-1 text-xs text-white/65">
                  Tocá tu primer trago para estrenar el feed en vivo.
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
                      <span className="truncate">{bev.is_water ? 'Agüita' : bev.name}</span>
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

      {/* Header */}
      <header className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display truncate text-lg font-extrabold tracking-tight text-white">
            {data.event.name}
          </h1>
          <p
            className={`font-data text-[11px] ${
              isAfterMode ? 'font-semibold text-fuchsia-300' : 'text-white/45'
            }`}
          >
            {isAfterMode
              ? `⚡ MODO AFTER · ${timeInfo.formatted} hs`
              : `${timeInfo.formatted} hs · ${hourly.title}`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={() => {
              setDraftName(profile.name);
              setDraftEmoji(profile.emoji);
              setOnboardingStep(1);
            }}
            className="glass-card flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white/90 hover:bg-white/15"
          >
            <span>{profile.emoji || '🪩'}</span>
            <span className="max-w-[84px] truncate">{profile.name || 'Sumarte'}</span>
          </button>

          <button
            onClick={() => setOnboardingStep(2)}
            className="font-data glass-card flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white/70 hover:bg-white/15 hover:text-white"
            aria-label="Cómo funciona"
          >
            ?
          </button>
        </div>
      </header>

      {/* CARTEL ÚNICO DE MODO AFTER (post 01:00) */}
      {isAfterMode && !afterBannerDismissed && (
        <section className="mb-4 rounded-3xl border border-fuchsia-400/50 bg-gradient-to-br from-fuchsia-600/25 via-purple-600/20 to-indigo-600/25 p-4 shadow-[0_0_24px_rgba(217,70,239,0.22)]">
          <div className="flex items-center justify-between">
            <span className="font-data text-[10px] font-bold uppercase tracking-widest text-fuchsia-200">
              🔓 Modo After activado
            </span>
            <button
              onClick={() => setAfterBannerDismissed(true)}
              className="text-[11px] text-white/60 hover:text-white"
            >
              Ocultar ✕
            </button>
          </div>
          <p className="font-display mt-1.5 text-base font-bold text-white">
            Bueno, ahora sí: sin jefes, sin horarios y sin excusas.
          </p>
          <p className="mt-1 text-xs text-fuchsia-100/85">
            Qué no haría uno por los KPIs… a jugar y que gane el mejor.
          </p>
          <a
            href={`/e/${token}/wrapped${simMode ? '?sim=1' : ''}`}
            className="font-data mt-3 inline-block rounded-full bg-fuchsia-400 px-3.5 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-fuchsia-300"
          >
            Ver BA Wrapped 2026 →
          </a>
        </section>
      )}

      {/* Upcoming Events + Acceso a BA Wrapped */}
      {nextMilestone && (
        <section className="mb-4">
          <button
            onClick={() => setAgendaOpen((o) => !o)}
            className="glass-card flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left transition hover:bg-white/10"
          >
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <span className="shrink-0">📅</span>
              <span className="truncate text-white/85">
                <strong className="font-data font-semibold text-white">{nextMilestone.time}</strong>{' '}
                · {nextMilestone.title}
              </span>
            </div>
            <div className="font-data ml-2 flex shrink-0 items-center gap-1.5 text-[11px] text-sky-300">
              <span>{nextMilestone.countdown || nextMilestone.status}</span>
              <span className="text-white/45">{agendaOpen ? '▴' : '▾'}</span>
            </div>
          </button>

          {agendaOpen && (
            <div className="glass-card mt-1.5 space-y-2 rounded-2xl p-3 text-xs">
              {upcomingItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-data text-[11px] text-white/50">{item.time}</span>
                    <span className="text-white/90">{item.title}</span>
                  </div>
                  {item.id === 'wrapped' && wrappedAvailable ? (
                    <a
                      href={`/e/${token}/wrapped${simMode ? '?sim=1' : ''}`}
                      className="font-data rounded-full bg-sky-400 px-2.5 py-0.5 text-[10px] font-bold text-slate-950"
                    >
                      Ver Wrapped →
                    </a>
                  ) : (
                    <span
                      className={`font-data rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        item.status === 'Disponible'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : item.status === 'Completado'
                          ? 'bg-white/10 text-white/45'
                          : 'bg-sky-500/15 text-sky-300'
                      }`}
                    >
                      {item.countdown || item.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* EVENTO HORARIO (solo antes de la 01:00) */}
      {showHourlyAlert && hourlyAlert && (
        <section className="mb-4 rounded-3xl border border-rose-400/40 bg-gradient-to-br from-rose-500/20 to-amber-500/15 p-4 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="font-data text-[10px] font-bold uppercase tracking-widest text-rose-200">
              {hourlyAlert.badge}
            </span>
            <button
              onClick={() => setDismissedHourId(hourlyAlert.id)}
              className="text-[11px] text-white/60 hover:text-white"
            >
              Ocultar ✕
            </button>
          </div>
          <div className="mt-2 space-y-1.5 text-xs text-white/95">
            {hourlyAlert.lines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </section>
      )}

      {/* Banner de Foto grupal (solo antes de la 01:00) */}
      {!isAfterMode && photoBanner && (
        <section className="mb-4 rounded-2xl border border-indigo-400/35 bg-indigo-500/15 px-4 py-3">
          <p className="font-display text-sm font-bold text-indigo-100">📸 Momento foto grupal</p>
          <p className="mt-0.5 text-xs text-indigo-100/90">
            {photoMsg || photoBanner.messages[0]}
          </p>
          <p className="mt-1 text-[11px] text-indigo-200/70">
            Júntense ahora para sacar la foto grupal del equipo.
          </p>
        </section>
      )}

      {/* NIVEL 1 — FOCO PRINCIPAL */}
      <section
        className={`glass-card mb-5 rounded-3xl p-5 ${
          isAfterMode ? 'border border-fuchsia-400/35 shadow-[0_0_24px_rgba(217,70,239,0.14)]' : ''
        }`}
      >
        <div className="font-data flex items-center justify-between text-[10px] uppercase tracking-widest text-white/45">
          <span>Ambiente del equipo</span>
          <span>{data.stats.activeSessions} activos</span>
        </div>

        <h2 className="font-display mt-1.5 text-3xl font-extrabold tracking-tight text-white">
          {ambiente.title}
        </h2>
        <p className="mt-1 text-sm text-white/75">{ambienteMsg || ambiente.messages[0]}</p>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-2xl bg-white/5 px-3.5 py-2.5">
            <p className="font-data text-[10px] uppercase tracking-wider text-sky-300/80">
              Identidad grupal
            </p>
            <p className="font-display mt-0.5 text-base font-bold text-white">
              {data.event.current_identity_label}
            </p>
            <p className="text-[11px] text-white/55">{data.event.current_identity_reason}</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
            <p className="font-data text-[10px] uppercase tracking-wider text-amber-300/80">
              Tu perfil · {profile.emoji || '🪩'}
            </p>
            <p className="font-display mt-0.5 text-base font-bold text-white">
              {personalIdentity.label}
            </p>
            <p className="text-[11px] text-white/55">{personalIdentity.detail}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-3">
          <div>
            <p className="font-data text-[10px] uppercase tracking-wider text-white/45">
              Tragos del equipo
            </p>
            <p className="font-display text-3xl font-extrabold text-white">
              {data.stats.totalAlcoholic}
            </p>
          </div>
          <div>
            <p className="font-data text-[10px] uppercase tracking-wider text-sky-300/75">
              Agüita
            </p>
            <p className="font-display text-3xl font-extrabold text-sky-200">
              {data.stats.totalWater}
            </p>
          </div>
        </div>
      </section>

      {/* NIVEL 2 — ACCIÓN PRINCIPAL */}
      <section className="mb-6">
        <div className="mb-2.5 flex items-end justify-between px-1">
          <div>
            <h3 className="font-display text-base font-bold text-white">¿Qué estás tomando?</h3>
            <p className="text-[11px] text-white/50">Tocá una opción para sumar +1</p>
          </div>
          {data.lastOwnRegistration && (
            <button
              onClick={handleUndo}
              className="font-data text-[11px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white"
            >
              Deshacer (-1)
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {data.beverages.map((bev) => {
            const count = data.stats.countsByBeverage[bev.id] ?? 0;
            const isWater = bev.is_water;
            const displayName = isWater ? 'Agüita' : bev.name;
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
                    <p className="truncate text-sm font-semibold text-white">{displayName}</p>
                    <p className="text-[10px] text-white/50">
                      {isWater ? 'No suma alcohol, pero suma hidratación' : '+1 al equipo'}
                    </p>
                  </div>
                </div>
                <span className="font-data ml-2 shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white/85">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* MINI RANKING DE BEBEDORES (Fiesta + After) */}
      {topDrinkers.length > 0 && (
        <section
          className={`glass-card mb-5 rounded-3xl p-4 ${
            isAfterMode ? 'border border-fuchsia-400/40 bg-fuchsia-500/10' : ''
          }`}
        >
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-white">
                {isAfterMode ? '🔥 Podio del After' : '🏆 Top 3 de la barra'}
              </h3>
              <p className="text-[11px] text-white/50">
                {isAfterMode ? 'Sin jefes: que gane el mejor' : 'Los que más tragos llevan sumados'}
              </p>
            </div>
            <span className="font-data text-[10px] uppercase tracking-wider text-white/45">
              En vivo
            </span>
          </div>

          <ul className="space-y-2">
            {topDrinkers.map((person, idx) => (
              <li
                key={`${person.name}-${idx}`}
                className="flex items-center justify-between rounded-2xl bg-white/[0.05] px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="text-lg leading-none">{MEDALS[idx] || '🏅'}</span>
                  <span className="truncate text-sm font-semibold text-white">
                    {person.emoji} {person.name}
                  </span>
                </div>
                <span
                  className={`font-data shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    idx === 0
                      ? isAfterMode
                        ? 'bg-fuchsia-400/25 text-fuchsia-200'
                        : 'bg-amber-400/20 text-amber-200'
                      : 'bg-white/10 text-white/80'
                  }`}
                >
                  {person.count} {person.count === 1 ? 'trago' : 'tragos'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* BINGO BA 3×3 */}
      <section className="glass-card mb-5 rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-white">🎯 Bingo BA</h3>
            <p className="text-[11px] text-white/50">
              Línea = brindis grupal · Cartón lleno = shot para todos
            </p>
          </div>
          <span className="font-data rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-sky-200">
            {bingoResolved.checked.filter(Boolean).length}/9
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {BINGO_CELLS.map((cell, idx) => {
            const isChecked = bingoResolved.checked[idx];
            const cardStyle = isChecked
              ? 'border-emerald-400/70 bg-emerald-500/20 text-white shadow-[0_0_16px_rgba(52,211,153,0.28)]'
              : cell.auto
              ? 'cursor-default border-sky-400/40 bg-sky-500/12 text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.22)]'
              : 'border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/10 active:scale-[0.97]';

            return (
              <button
                key={cell.id}
                disabled={cell.auto}
                onClick={() => toggleBingoCell(cell.id, !isChecked)}
                className={`flex min-h-[78px] flex-col justify-between rounded-2xl border p-2 text-left text-[10px] leading-tight transition ${cardStyle}`}
              >
                <span className="font-medium">
                  {customBingoLabels?.[cell.id] || cell.label}
                </span>
                <span className="font-data mt-1 text-[9px] uppercase tracking-wider opacity-80">
                  {isChecked ? '✓ Listo' : cell.auto ? '⚡ Auto' : 'Tocar'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* NIVEL 3 — FEED EN VIVO */}
      <section className="glass-card mb-4 rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="font-data text-[10px] font-semibold uppercase tracking-widest text-emerald-300/80">
            ● En vivo
          </span>
          <span className="truncate text-[11px] text-white/45">
            {hourlyMsg || hourly.messages[0]}
          </span>
        </div>

        {data.recentFeed && data.recentFeed.length > 0 ? (
          <ul className="space-y-2.5">
            {data.recentFeed.map((item) => {
              const bev = beverageMap.get(item.beverage_id);
              const bevName = bev ? (bev.is_water ? 'Agüita' : bev.name) : 'un trago';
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
                    {bev ? `${bev.icon} ${bevName}` : bevName}
                  </span>
                  <span className="font-data shrink-0 text-[10px] text-white/40">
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
          <span className="font-data text-[10px] font-semibold uppercase tracking-widest text-white/45">
            Market share de la noche
          </span>
          <div className="mt-3 space-y-2">
            {distribution.slice(0, 5).map((item) => (
              <div key={item.id}>
                <div className="flex justify-between text-[11px] text-white/70">
                  <span>
                    {item.icon} {item.name}
                  </span>
                  <span className="font-data">{item.pct}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full ${
                      isAfterMode
                        ? 'bg-gradient-to-r from-fuchsia-400 to-purple-400'
                        : 'bg-gradient-to-r from-sky-400 to-indigo-400'
                    }`}
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Footer discreto */}
      <footer className="font-data flex items-center justify-between px-2 text-[10px] text-white/35">
        <span>BA After Hours 2026</span>
        <Link href="/admin" className="hover:text-white/65">
          Admin
        </Link>
      </footer>
    </main>
  );
}
