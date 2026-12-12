export type EventPhase = 'H1' | 'H2' | 'AFTER' | 'OUT_OF_WINDOW';

export interface EventSchedule {
  official_start: string;
  h1_end: string;
  official_end: string;
  after_end: string;
  after_enabled: boolean;
}

/**
 * Intervalos semiabiertos con timestamps absolutos:
 * - H1:    [official_start, h1_end)
 * - H2:    [h1_end, official_end)
 * - AFTER: [official_end, after_end) (si after_enabled = true)
 */
export function resolvePhase(now: Date, schedule: EventSchedule): EventPhase {
  const t = now.getTime();
  const start = new Date(schedule.official_start).getTime();
  const h1End = new Date(schedule.h1_end).getTime();
  const offEnd = new Date(schedule.official_end).getTime();
  const afterEnd = new Date(schedule.after_end).getTime();

  if (t >= start && t < h1End) return 'H1';
  if (t >= h1End && t < offEnd) return 'H2';
  if (schedule.after_enabled && t >= offEnd && t < afterEnd) return 'AFTER';
  return 'OUT_OF_WINDOW';
}

export function getBuenosAiresTimeParts(date: Date, timeZone = 'America/Argentina/Buenos_Aires') {
  const formatter = new Intl.DateTimeFormat('es-AR', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const hour = parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10);
  const minute = parseInt(parts.find((p) => p.type === 'minute')?.value ?? '0', 10);
  return {
    hour: hour === 24 ? 0 : hour,
    minute,
    formatted: `${String(hour === 24 ? 0 : hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}
