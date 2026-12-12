'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

interface EventRow {
  id: string;
  name: string;
  access_token: string;
  official_start: string;
  h1_end: string;
  official_end: string;
  after_end: string;
  after_enabled: boolean;
  registration_open: boolean;
}

interface AuditRow {
  id: string;
  action: string;
  target_id: string | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
}

interface RegRow {
  id: string;
  phase: string;
  status: string;
  created_at: string;
  beverages?: { name: string; icon: string };
}

const SIM_PRESETS = [
  { label: '19:15 (Inicio + Foto)', iso: '2026-12-18T19:15:00-03:00' },
  { label: '21:50 (Pre-H1)', iso: '2026-12-18T21:50:00-03:00' },
  { label: '22:15 (H1 Review)', iso: '2026-12-18T22:15:00-03:00' },
  { label: '00:50 (Foto final)', iso: '2026-12-19T00:50:00-03:00' },
  { label: '01:20 (After Scope)', iso: '2026-12-19T01:20:00-03:00' },
  { label: '04:10 (0.01 FTE)', iso: '2026-12-19T04:10:00-03:00' },
];

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [pin, setPin] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [event, setEvent] = useState<EventRow | null>(null);
  const [regs, setRegs] = useState<RegRow[]>([]);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [viewSim, setViewSim] = useState(false);
  const [simTime, setSimTime] = useState(SIM_PRESETS[0].iso);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadAdminData = useCallback(async (simFlag: boolean) => {
    const evRes = await fetch('/api/admin/event');
    if (!evRes.ok) return;
    const { event: ev } = await evRes.json();
    setEvent(ev);

    const regRes = await fetch(`/api/admin/registrations?eventId=${ev.id}&sim=${simFlag ? '1' : '0'}`);
    if (regRes.ok) {
      const j = await regRes.json();
      setRegs(j.registrations);
      setAudits(j.audits);
    }
  }, []);

  useEffect(() => {
    fetch('/api/admin/auth')
      .then((r) => r.json())
      .then((j) => {
        setAuthed(j.authenticated);
        if (j.authenticated) loadAdminData(viewSim);
      });
  }, [loadAdminData, viewSim]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch('/api/admin/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setAuthError(j.error || 'Error de acceso.');
      return;
    }
    setAuthed(true);
    setPin('');
    loadAdminData(viewSim);
  }

  async function handleLogout() {
    await fetch('/api/admin/auth', { method: 'DELETE' });
    setAuthed(false);
  }

  async function saveEventPatch(patch: Partial<EventRow>) {
    if (!event) return;
    const res = await fetch('/api/admin/event', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: event.id, ...patch }),
    });
    if (res.ok) {
      setStatusMsg('Cambios guardados y auditados.');
      await loadAdminData(viewSim);
      setTimeout(() => setStatusMsg(null), 2500);
    }
  }

  async function removeRegistration(id: string) {
    if (!event) return;
    await fetch('/api/admin/registrations', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: event.id, registrationId: id }),
    });
    await loadAdminData(viewSim);
  }

  async function resetSimulation() {
    if (!event) return;
    await fetch('/api/admin/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: event.id }),
    });
    setStatusMsg('Datos de simulación limpiados.');
    await loadAdminData(true);
  }

  if (authed === null) {
    return <main className="p-8 text-center text-xs text-white/60">Verificando sesión...</main>;
  }

  if (!authed) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm items-center justify-center p-6">
        <form onSubmit={handleLogin} className="glass-card w-full rounded-3xl p-6">
          <h1 className="text-lg font-semibold text-white">Panel Admin</h1>
          <p className="mt-1 text-xs text-white/55">Validación segura en backend.</p>
          <input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Ingresá el PIN"
            className="mt-4 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-400"
          />
          {authError && <p className="mt-2 text-xs text-rose-300">{authError}</p>}
          <button
            type="submit"
            className="mt-4 w-full rounded-xl bg-sky-500/80 py-2.5 text-sm font-medium text-white hover:bg-sky-500"
          >
            Ingresar
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white">Admin — BA After Hours 2026</h1>
          {event && (
            <p className="text-xs text-white/55">
              Enlace QR privado:{' '}
              <Link href={`/e/${event.access_token}`} className="text-sky-300 underline">
                /e/{event.access_token}
              </Link>
            </p>
          )}
        </div>
        <button onClick={handleLogout} className="text-xs text-white/50 underline">
          Salir
        </button>
      </header>

      {statusMsg && (
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}

      {event && (
        <>
          {/* Control operativo y horarios */}
          <section className="glass-card rounded-3xl p-5">
            <h2 className="text-sm font-semibold text-white">Control operativo y horarios</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => saveEventPatch({ registration_open: !event.registration_open })}
                className={`rounded-xl px-3.5 py-2 text-xs font-medium ${
                  event.registration_open
                    ? 'bg-emerald-500/25 text-emerald-200'
                    : 'bg-rose-500/25 text-rose-200'
                }`}
              >
                Registro: {event.registration_open ? 'Abierto (cerrar)' : 'Cerrado (reabrir)'}
              </button>
              <button
                onClick={() => saveEventPatch({ after_enabled: !event.after_enabled })}
                className={`rounded-xl px-3.5 py-2 text-xs font-medium ${
                  event.after_enabled
                    ? 'bg-indigo-500/25 text-indigo-200'
                    : 'bg-white/10 text-white/60'
                }`}
              >
                After Hours: {event.after_enabled ? 'Activado' : 'Desactivado'}
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  ['official_start', 'Inicio oficial'],
                  ['h1_end', 'Fin H1 (Review)'],
                  ['official_end', 'Cierre oficial (Wrapped)'],
                  ['after_end', 'Cierre After (EOD)'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="block text-xs text-white/65">
                  {label} (ISO -03:00)
                  <input
                    type="text"
                    defaultValue={event[field]}
                    onBlur={(e) => {
                      if (e.target.value !== event[field]) {
                        saveEventPatch({ [field]: e.target.value });
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Simulador horario aislado */}
          <section className="glass-card rounded-3xl p-5">
            <h2 className="text-sm font-semibold text-amber-200">
              🧪 Simulador horario (aislado de producción)
            </h2>
            <p className="mt-1 text-xs text-white/60">
              Permite probar estados, horarios y registros sin contaminar los datos reales.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SIM_PRESETS.map((p) => (
                <button
                  key={p.iso}
                  onClick={() => setSimTime(p.iso)}
                  className={`rounded-xl px-3 py-1.5 text-xs ${
                    simTime === p.iso ? 'bg-amber-400/30 text-amber-100' : 'bg-white/10 text-white/70'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href={`/e/${event.access_token}?sim=1&simTime=${encodeURIComponent(simTime)}`}
                target="_blank"
                className="rounded-xl bg-amber-500/80 px-4 py-2 text-xs font-semibold text-black"
              >
                Abrir app en modo simulación ↗
              </Link>
              <button
                onClick={resetSimulation}
                className="rounded-xl border border-amber-400/30 px-4 py-2 text-xs text-amber-200"
              >
                Limpiar datos de prueba
              </button>
            </div>
          </section>

          {/* Corrección de registros */}
          <section className="glass-card rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Últimos registros</h2>
              <button
                onClick={() => setViewSim(!viewSim)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-white/75"
              >
                Viendo: {viewSim ? 'Simulación' : 'Producción'}
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {regs.length === 0 && <p className="text-xs text-white/45">Sin registros.</p>}
              {regs.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-xs"
                >
                  <span>
                    {r.beverages?.icon} {r.beverages?.name} ·{' '}
                    <span className="text-white/50">{r.phase}</span> ·{' '}
                    <span className="text-white/40">{r.status}</span>
                  </span>
                  {r.status === 'active' && (
                    <button
                      onClick={() => removeRegistration(r.id)}
                      className="text-rose-300 underline"
                    >
                      Eliminar
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Auditoría */}
          <section className="glass-card rounded-3xl p-5">
            <h2 className="text-sm font-semibold text-white">Auditoría de cambios (P0)</h2>
            <div className="mt-3 space-y-1.5 text-xs text-white/65">
              {audits.length === 0 && <p className="text-white/45">Sin eventos de auditoría.</p>}
              {audits.map((a) => (
                <div key={a.id} className="rounded-lg bg-white/5 px-3 py-2">
                  <span className="font-mono text-sky-300">{a.action}</span>{' '}
                  <span className="text-white/40">
                    ({new Date(a.created_at).toLocaleTimeString('es-AR')})
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
