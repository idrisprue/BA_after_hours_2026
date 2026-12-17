'use client';

import { useState } from 'react';

const DEFAULT_BINGO = [
  { id: 'five_same', label: 'Alguien llegó a 5 del mismo trago', auto: true },
  { id: 'stays_here', label: 'Alguien tiró un "esto queda acá"', auto: false },
  { id: 'ten_waters', label: '10+ Agüitas del equipo', auto: true },
  { id: 'emotional_toast', label: 'Discurso emotivo o brindis espontáneo', auto: false },
  { id: 'cmg_moment', label: 'Alguien se olvidó qué estaba contando', auto: false },
  { id: 'spilled_drink', label: 'Se cayó un vaso o se volcó un trago', auto: false },
  { id: 'zero_alcohol', label: 'Alguien tomó solo Agüita', auto: true },
  { id: 'leaving_in_10', label: 'Dijo "en 10 me voy" y sigue ahí', auto: false },
  { id: 'four_distinct', label: 'Alguien probó 4+ tragos distintos', auto: true },
];

export default function AdminQuickTools() {
  // Agregar trago
  const [drinkName, setDrinkName] = useState('');
  const [drinkIcon, setDrinkIcon] = useState('🍹');
  const [isAlcoholic, setIsAlcoholic] = useState(true);
  const [drinkMsg, setDrinkMsg] = useState<string | null>(null);
  const [savingDrink, setSavingDrink] = useState(false);

  // Editar textos del Bingo
  const [labels, setLabels] = useState<Record<string, string>>(
    Object.fromEntries(DEFAULT_BINGO.map((c) => [c.id, c.label]))
  );
  const [bingoMsg, setBingoMsg] = useState<string | null>(null);
  const [savingBingo, setSavingBingo] = useState(false);

  async function handleAddDrink(e: React.FormEvent) {
    e.preventDefault();
    if (!drinkName.trim()) return;
    setSavingDrink(true);
    setDrinkMsg(null);
    try {
      const res = await fetch('/api/admin/beverages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: drinkName, icon: drinkIcon, isAlcoholic }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDrinkMsg(j.error || 'Error al agregar trago.');
      } else {
        setDrinkMsg(`✅ Agregado: ${drinkIcon} ${drinkName}`);
        setDrinkName('');
      }
    } finally {
      setSavingDrink(false);
    }
  }

  async function handleSaveBingo() {
    setSavingBingo(true);
    setBingoMsg(null);
    try {
      const res = await fetch('/api/bingo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customLabels: labels }),
      });
      if (!res.ok) {
        setBingoMsg('Error al guardar los textos.');
      } else {
        setBingoMsg('✅ Textos del Bingo actualizados en vivo.');
      }
    } finally {
      setSavingBingo(false);
    }
  }

  return (
    <div className="mt-6 space-y-5">
      {/* 1. Agregar Trago */}
      <section className="rounded-3xl border border-white/15 bg-white/5 p-4">
        <h2 className="text-base font-bold text-white">🍹 Agregar trago en vivo</h2>
        <p className="mt-0.5 text-xs text-white/60">
          Aparece al instante en el celular de todos.
        </p>

        <form onSubmit={handleAddDrink} className="mt-3 space-y-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={drinkIcon}
              onChange={(e) => setDrinkIcon(e.target.value)}
              className="w-14 rounded-xl border border-white/15 bg-black/30 px-2 py-2 text-center text-lg text-white"
              aria-label="Emoji"
            />
            <input
              type="text"
              placeholder="Ej: Aperol, Campari, Sidra..."
              value={drinkName}
              onChange={(e) => setDrinkName(e.target.value)}
              className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-white/35"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-white/80">
            <input
              type="checkbox"
              checked={isAlcoholic}
              onChange={(e) => setIsAlcoholic(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Tiene alcohol (suma al contador de tragos)
          </label>

          <button
            type="submit"
            disabled={savingDrink || !drinkName.trim()}
            className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-40"
          >
            {savingDrink ? 'Agregando...' : '+ Agregar trago'}
          </button>

          {drinkMsg && <p className="text-xs text-emerald-300">{drinkMsg}</p>}
        </form>
      </section>

      {/* 2. Editar Bingo */}
      <section className="rounded-3xl border border-white/15 bg-white/5 p-4">
        <h2 className="text-base font-bold text-white">🎯 Editar textos del Bingo</h2>
        <p className="mt-0.5 text-xs text-white/60">
          Cambiá cualquier casilla y guardá para actualizar a todos.
        </p>

        <div className="mt-3 space-y-2">
          {DEFAULT_BINGO.map((cell, idx) => (
            <div key={cell.id} className="flex items-center gap-2">
              <span className="w-5 text-center font-mono text-[11px] text-white/45">
                {idx + 1}
              </span>
              <input
                type="text"
                value={labels[cell.id] ?? cell.label}
                onChange={(e) => setLabels((prev) => ({ ...prev, [cell.id]: e.target.value }))}
                className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white"
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={handleSaveBingo}
          disabled={savingBingo}
          className="mt-3 w-full rounded-xl bg-emerald-400 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-40"
        >
          {savingBingo ? 'Guardando...' : 'Guardar textos del Bingo'}
        </button>

        {bingoMsg && <p className="mt-2 text-xs text-emerald-300">{bingoMsg}</p>}
      </section>
    </div>
  );
}
