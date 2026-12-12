export interface BeverageCount {
  slug: string;
  name: string;
  count: number;
  isWater: boolean;
  isAlcoholic: boolean;
}

export interface IdentityResult {
  code: string;
  label: string;
  reason: string;
}

const IDENTITY_MAP: Record<string, string> = {
  fernet: 'República Independiente de Córdoba',
  gin_tonic: 'Todo muy Palermo',
  aperol: 'Amigo de Chacagiales',
  campari: 'Viviendo en el 2014',
  birrita: 'Birness Analysts',
};

export const COOLDOWN_MS = 5 * 60 * 1000; // 5 minutos globales

/**
 * Reglas aprobadas:
 * - Porcentajes SIN redondear para evaluar condiciones; redondeo solo en presentación.
 * - Muestra mínima: 10 registros válidos totales.
 * - Hidratación tiene prioridad sobre identidades alcohólicas:
 *   - >= 50%: La máquina corporativa
 *   - >= 30% y < 50%: Business Analysts funcionales
 * - Casos contemplados: 0 alcohólicos, 1 sola categoría, empates 2 o 3+ categorías,
 *   bebida líder sin identidad asignada.
 */
export function evaluateTeamIdentity(counts: BeverageCount[]): IdentityResult {
  const totalValid = counts.reduce((acc, b) => acc + b.count, 0);

  if (totalValid < 10) {
    return {
      code: 'insufficient_data',
      label: 'Estamos analizando los datos',
      reason: `Muestra insuficiente (${totalValid}/10 registros).`,
    };
  }

  const waterCount = counts
    .filter((b) => b.isWater)
    .reduce((acc, b) => acc + b.count, 0);

  const waterRatio = (waterCount / totalValid) * 100;

  if (waterRatio >= 50) {
    return {
      code: 'la_maquina_corporativa',
      label: 'La máquina corporativa',
      reason: `Agua táctica representa el ${Math.round(waterRatio)}% de los registros.`,
    };
  }

  if (waterRatio >= 30 && waterRatio < 50) {
    return {
      code: 'ba_funcionales',
      label: 'Business Analysts funcionales',
      reason: `Hidratación sostenida (${Math.round(waterRatio)}% de agua táctica).`,
    };
  }

  const alcList = counts
    .filter((b) => b.isAlcoholic && b.count > 0)
    .sort((a, b) => b.count - a.count);

  const totalAlc = alcList.reduce((acc, b) => acc + b.count, 0);

  if (totalAlc === 0) {
    return {
      code: 'la_maquina_corporativa',
      label: 'La máquina corporativa',
      reason: 'Sin registros alcohólicos.',
    };
  }

  const withPct = alcList.map((b) => ({
    ...b,
    pct: (b.count / totalAlc) * 100, // Sin redondear
  }));

  const first = withPct[0];

  // Una única categoría alcohólica registrada
  if (withPct.length === 1) {
    const mapped = IDENTITY_MAP[first.slug];
    return {
      code: mapped ? `leader_${first.slug}` : `unmapped_${first.slug}`,
      label: mapped ?? `${first.name} (${Math.round(first.pct)}%)`,
      reason: `Dominio absoluto de ${first.name}.`,
    };
  }

  const second = withPct[1];
  const diffTopTwo = first.pct - second.pct;
  const tiedAtTopCount = withPct.filter((b) => first.pct - b.pct <= 5).length;

  // Combinaciones específicas solo cuando disputan exactamente 2 líderes (<= 5 pp)
  if (tiedAtTopCount === 2 && diffTopTwo <= 5) {
    const topTwoSlugs = new Set([first.slug, second.slug]);
    if (topTwoSlugs.has('fernet') && topTwoSlugs.has('gin_tonic')) {
      return {
        code: 'la_grieta',
        label: 'La grieta',
        reason: 'Fernet y Gin Tonic se disputan el liderazgo.',
      };
    }
    if (topTwoSlugs.has('gin_tonic') && topTwoSlugs.has('aperol')) {
      return {
        code: 'corredor_norte',
        label: 'Corredor norte',
        reason: 'Gin Tonic y Aperol lideran palo a palo.',
      };
    }
  }

  // Distribución pareja: >= 4 categorías alcohólicas y líder < 25%
  if (withPct.length >= 4 && first.pct < 25) {
    return {
      code: 'cada_uno_entendio',
      label: 'Cada uno entendió algo distinto',
      reason: `${withPct.length} categorías activas y líder por debajo del 25%.`,
    };
  }

  // Empate técnico entre 2 o 3+ categorías (<= 5 pp)
  if (diffTopTwo <= 5) {
    return {
      code: 'depende',
      label: 'Depende',
      reason:
        tiedAtTopCount >= 3
          ? `Empate técnico entre ${tiedAtTopCount} bebidas.`
          : `Empate técnico entre ${first.name} y ${second.name}.`,
    };
  }

  // Identidad dominante (> 5 pp)
  const mapped = IDENTITY_MAP[first.slug];
  return {
    code: mapped ? `leader_${first.slug}` : `unmapped_${first.slug}`,
    label: mapped ?? `${first.name} (${Math.round(first.pct)}%)`,
    reason: `${first.name} lidera con el ${Math.round(first.pct)}%.`,
  };
}

export function shouldUpdateGlobalIdentity(
  currentCode: string,
  nextCode: string,
  lastUpdatedAt: string | null,
  nowMs: number
): boolean {
  if (currentCode === nextCode) return false;
  if (currentCode === 'insufficient_data') return true;
  if (!lastUpdatedAt) return true;
  return nowMs - new Date(lastUpdatedAt).getTime() >= COOLDOWN_MS;
}
