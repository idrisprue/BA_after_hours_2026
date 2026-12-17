'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AdminQuickTools from '@/components/AdminQuickTools';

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
  { label: '19:15 (Inicio + Foto)', iso: '2026-12-17T19:15:00-03:00' },
  { label: '21:50 (Pre-H1)', iso: '2026-12-17T21:50:00-03:00' },
  { label: '22:15 (H1 Review)', iso: '2026-12-17T22:15:00-03:00' },
  { label: '23:15 (Desafío 23h)', iso: '2026-12-17T23:15:00-03:00' },
  { label: '00:50 (Foto final)', iso: '2026-12-18T00:50:00-03:00' },
  { label: '01:20 (Modo After)', iso: '2026-12-18T01:20:00-03:00' },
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
            className="mt-4 w-full rounded-xl bg-sky
