import { getBuenosAiresTimeParts } from './phases';

export interface NarrativeState {
  id: string;
  min: number;
  max: number;
  title: string;
  messages: string[];
}

export const AMBIENTE_STATES: NarrativeState[] = [
  {
    id: 'gente_de_bien',
    min: 0,
    max: 10,
    title: 'Gente de bien',
    messages: [
      'Todo bajo control por acá.',
      'Arrancando tranqui la noche.',
      'El equipo en condiciones normales de operación.',
    ],
  },
  {
    id: 'bueno_arrancamos',
    min: 11,
    max: 25,
    title: 'Bueno, arrancamos',
    messages: [
      'Che, al final vino todo el mundo.',
      'Bueno, ¿y los que dijeron que no venían?',
      'Igual yo vine por la comida.',
    ],
  },
  {
    id: 'hay_confianza',
    min: 26,
    max: 45,
    title: 'Hay confianza',
    messages: [
      'AHHHH, ahora entiendo todo.',
      '¿¿¿Cómo que nunca me contaste esto???',
      'Bueno, esto queda acá igual.',
      'Necesito un poco más de contexto.',
    ],
  },
  {
    id: 'pero_escuchame',
    min: 46,
    max: 65,
    title: 'Pero escuchame una cosa',
    messages: [
      'No, pará, dejame terminar.',
      'Bueno, cuestión que nada que ver con lo que te estaba contando.',
      'Igual banco una banda.',
      'No sé si me explico.',
    ],
  },
  {
    id: 'cronicamente_gagas',
    min: 66,
    max: 85,
    title: 'CronicaMente Gagas',
    messages: [
      '¿Qué te estaba diciendo?',
      'Perdón, me quedé re tildada.',
      'No sé, chicos, estoy gaga.',
      'Bueno, en mi cabeza tenía sentido.',
    ],
  },
  {
    id: 'que_personaje',
    min: 86,
    max: 110,
    title: 'Qué personaje',
    messages: [
      'No sabía que teníamos este nivel de personajes en el equipo.',
      'Igual qué tipazo.',
      'Hay gente que de lunes a viernes es otra persona.',
      'Necesito saber quién puso este tema.',
    ],
  },
  {
    id: 'hermoso_grupo_humano',
    min: 111,
    max: Infinity,
    title: 'Hermoso grupo humano',
    messages: [
      'Mismo equipo, seis horas de desarrollo de personaje.',
      'Qué lindo equipo, por favor.',
      'Bueno, el lunes nos vemos.',
    ],
  },
];

// Fotos inicial y final dependen EXCLUSIVAMENTE del horario, no del consumo
export const INITIAL_PHOTO_MESSAGES = [
  '📸 Foto grupal ahora que estamos todos producidos.',
  '📸 Aprovechemos que todavía estamos todos facheros.',
  '📸 Foto del equipo en condiciones normales de operación.',
];

export const FINAL_PHOTO_MESSAGES = [
  '📸 Foto final. Necesito ese antes y después.',
  '📸 Bueno, júntense que falta la foto del después.',
  '📸 Mismo equipo, seis horas de desarrollo de personaje.',
];

export const AGUA_TACTICA_MESSAGES = [
  'Prevención temprana del CMG.',
  'La máquina corporativa requiere mantenimiento.',
  'Bien ahí, máquina.',
  'Una decisión basada en datos.',
  'Excelente gestión de recursos.',
  'Esto sí que es pensar a largo plazo.',
  'Banco esta iniciativa.',
  'Se agradece el compromiso con la continuidad operativa.',
  'Una neurona menos en riesgo.',
  'Alguien está pensando en el lunes.',
];

export interface HourlySlot {
  key: string;
  label: string;
  title: string;
  messages: string[];
  isAfter?: boolean;
}

export const OFFICIAL_HOURLY_SLOTS: HourlySlot[] = [
  {
    key: '19:00',
    label: '19:00',
    title: 'Los que vinieron por la comida',
    messages: [
      'Se nota quién leyó bien la invitación.',
      'Los puntuales y los que no merendaron.',
      'Che, ¿a qué hora sale la comida?',
    ],
  },
  {
    key: '20:00',
    label: '20:00',
    title: 'Van llegando al baile',
    messages: [
      'Gracias por sumarse, chicos.',
      'Los que dijeron «estoy llegando» hace 40 minutos.',
      '¿Estamos todos o falta alguien?',
    ],
  },
  {
    key: '21:00',
    label: '21:00',
    title: 'Se armó',
    messages: [
      'Bueno, ahora sí estamos todos en la misma.',
      'Excelente convocatoria, la verdad.',
      'Qué lindo que nos juntemos sin una agenda de por medio.',
    ],
  },
  {
    key: '22:00',
    label: '22:00',
    title: 'H1 Business Review',
    messages: [
      'Les compartimos los resultados del primer H.',
      'Van como tres horas de operación, les adjunto un reporte.',
      'A nivel equipo, la verdad que venimos bastante bien.',
    ],
  },
  {
    key: '23:00',
    label: '23:00',
    title: 'Internal use only',
    messages: [
      'Esto no lo pongas en el recap.',
      'Ah, perdón, ¿esto había que marcarlo como confidencial?',
      'Igual esto queda entre nosotros, ¿no?',
      'Esta parte no la documentemos.',
    ],
  },
  {
    key: '00:00',
    label: '00:00',
    title: 'No me busquen, estoy OOO',
    messages: [
      'Tengo el out of office activado, chicos.',
      'No estoy disponible hasta nuevo aviso.',
      'Por temas urgentes, contacten a otro BA.',
      'Estoy OOO, pero sigo acá.',
    ],
  },
  {
    key: '01:00',
    label: '01:00',
    title: 'Esto lo vemos el lunes, chicos',
    messages: [
      'Bueno, cualquier cosa me mandan un Teams.',
      'Lo dejamos pendiente para el lunes.',
      'Gracias por el espacio, chicos.',
      'Me llevo el accionable, pero no prometo nada.',
      'Buen finde, equipo.',
    ],
  },
];

export const AFTER_HOURLY_SLOTS: HourlySlot[] = [
  { key: '01:15', label: '01:15', title: 'Cambio de scope', messages: ['Me informan que todavía tenemos FTE disponible.'], isAfter: true },
  { key: '02:00', label: '02:00', title: 'Reestructuración del equipo', messages: ['Bueno, quedamos los que quedamos.'], isAfter: true },
  { key: '02:30', label: '02:30', title: 'Esto no estaba en el roadmap', messages: ['Claramente hubo un desvío respecto de la planificación inicial.'], isAfter: true },
  { key: '03:00', label: '03:00', title: 'Pending approval', messages: ['Igual ya estamos acá, chicos.'], isAfter: true },
  { key: '04:00', label: '04:00', title: '0.01 FTE disponible', messages: ['No me asignen nada más, por favor.'], isAfter: true },
  { key: '05:00', label: '05:00', title: 'Best effort', messages: ['Chicos, estamos haciendo lo que podemos.'], isAfter: true },
  { key: '06:00', label: '06:00', title: 'Ahora sí, EOD', messages: ['Bueno, chicos, esto definitivamente lo vemos el lunes.'], isAfter: true },
];

export function getAmbienteState(alcoholicCount: number): NarrativeState {
  return (
    AMBIENTE_STATES.find((s) => alcoholicCount >= s.min && alcoholicCount <= s.max) ??
    AMBIENTE_STATES[AMBIENTE_STATES.length - 1]
  );
}

export function getHourlySlot(now: Date, timeZone = 'America/Argentina/Buenos_Aires', afterEnabled = true): HourlySlot {
  const { hour, minute } = getBuenosAiresTimeParts(now, timeZone);
  const mins = hour * 60 + minute;

  // After Hours (01:15 - 06:59)
  if (afterEnabled && mins >= 75 && mins < 420) {
    if (mins >= 360) return AFTER_HOURLY_SLOTS[6]; // 06:00
    if (mins >= 300) return AFTER_HOURLY_SLOTS[5]; // 05:00
    if (mins >= 240) return AFTER_HOURLY_SLOTS[4]; // 04:00
    if (mins >= 180) return AFTER_HOURLY_SLOTS[3]; // 03:00
    if (mins >= 150) return AFTER_HOURLY_SLOTS[2]; // 02:30
    if (mins >= 120) return AFTER_HOURLY_SLOTS[1]; // 02:00
    return AFTER_HOURLY_SLOTS[0]; // 01:15
  }

  // Fiesta oficial
  if (hour === 19) return OFFICIAL_HOURLY_SLOTS[0];
  if (hour === 20) return OFFICIAL_HOURLY_SLOTS[1];
  if (hour === 21) return OFFICIAL_HOURLY_SLOTS[2];
  if (hour === 22) return OFFICIAL_HOURLY_SLOTS[3];
  if (hour === 23) return OFFICIAL_HOURLY_SLOTS[4];
  if (hour === 0) return OFFICIAL_HOURLY_SLOTS[5];
  if (hour === 1) return OFFICIAL_HOURLY_SLOTS[6];

  // Fuera de franja: antes de las 19 muestra el primer bloque como previa
  return OFFICIAL_HOURLY_SLOTS[0];
}

export function getPhotoBanner(now: Date, timeZone = 'America/Argentina/Buenos_Aires'): { type: 'before' | 'after'; messages: string[] } | null {
  const { hour, minute } = getBuenosAiresTimeParts(now, timeZone);
  const mins = hour * 60 + minute;
  // Foto inicial disponible 19:00 a 20:15
  if (mins >= 19 * 60 && mins < 20 * 60 + 15) {
    return { type: 'before', messages: INITIAL_PHOTO_MESSAGES };
  }
  // Foto final reminder desde 00:45 hasta 01:30
  if (mins >= 45 && mins <= 90) {
    return { type: 'after', messages: FINAL_PHOTO_MESSAGES };
  }
  return null;
}

export function pickNextNonRepeating(messages: string[], previous?: string | null): string {
  if (messages.length <= 1) return messages[0] ?? '';
  const candidates = messages.filter((m) => m !== previous);
  const pool = candidates.length > 0 ? candidates : messages;
  return pool[Math.floor(Math.random() * pool.length)];
}
