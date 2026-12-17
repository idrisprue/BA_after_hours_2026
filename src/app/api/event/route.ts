import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase-server';
import { isAdminAuthenticated } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token');
    const sessionId = req.nextUrl.searchParams.get('sessionId');
    const simParam = req.nextUrl.searchParams.get('sim') === '1';

    if (!token) {
      return NextResponse.json({ error: 'Token de evento requerido.' }, { status: 400 });
    }

    let isSimulation = false;
    if (simParam) {
      const authed = await isAdminAuthenticated();
      if (!authed) {
        return NextResponse.json({ error: 'Modo simulación exclusivo para Admin.' }, { status: 403 });
      }
      isSimulation = true;
    }

    const supabase = getSupabaseServer();

    const { data: event, error: eventErr } = await supabase
      .from('events')
      .select('*')
      .eq('access_token', token)
      .single();

    if (eventErr || !event) {
      return NextResponse.json({ error: 'Evento no encontrado o token inválido.' }, { status: 404 });
    }

    const { data: beverages } = await supabase
      .from('beverages')
      .select('*')
      .eq('event_id', event.id)
      .eq('active', true)
      .order('sort_order', { ascending: true });

    const { data: regs } = await supabase
      .from('beverage_registrations')
      .select('id, beverage_id, session_id, phase, created_at, user_name, user_emoji')
      .eq('event_id', event.id)
      .eq('is_simulation', isSimulation)
      .eq('status', 'active')
      .order('created_at', { ascending: false });

    const activeRegs = regs ?? [];
    const bevMap = new Map((beverages ?? []).map((b) => [b.id, b]));

    const countsByBeverage: Record<string, number> = {};
    const ownCountsByBeverage: Record<string, number> = {};
    let totalAlcoholic = 0;
    let totalWater = 0;

    // Métricas por sesión para Alerta 23:00 y Bingo automático
    const sessionStats = new Map<
      string,
      {
        name: string;
        emoji: string;
        alcoholic: number;
        water: number;
        byBev: Record<string, number>;
      }
    >();

    for (const r of activeRegs) {
      countsByBeverage[r.beverage_id] = (countsByBeverage[r.beverage_id] ?? 0) + 1;
      if (sessionId && r.session_id === sessionId) {
        ownCountsByBeverage[r.beverage_id] = (ownCountsByBeverage[r.beverage_id] ?? 0) + 1;
      }

      const b = bevMap.get(r.beverage_id);
      if (b?.is_water) totalWater += 1;
      else if (b?.is_alcoholic) totalAlcoholic += 1;

   const cur = sessionStats.get(r.session_id) ?? {
     name: r.user_name || 'Alguien del equipo',
     emoji: r.user_emoji || '🪩',
     alcoholic: 0,
     water: 0,
     byBev: {} as Record<string, number>,
   };

      if (r.user_name && cur.name === 'Alguien del equipo') cur.name = r.user_name;
      if (r.user_emoji && cur.emoji === '🪩') cur.emoji = r.user_emoji;

      if (b?.is_water) {
        cur.water += 1;
      } else if (b?.is_alcoholic) {
        cur.alcoholic += 1;
        cur.byBev[r.beverage_id] = (cur.byBev[r.beverage_id] ?? 0) + 1;
      }
      sessionStats.set(r.session_id, cur);
    }

    const sessionsArr = Array.from(sessionStats.values());
    const sortedByAlc = [...sessionsArr].sort((a, b) => b.alcoholic - a.alcoholic);

    const leader = sortedByAlc.find((s) => s.alcoholic > 0) ?? null;
    const quietest =
      sortedByAlc.length > 1
        ? [...sessionsArr].sort((a, b) => a.alcoholic - b.alcoholic)[0]
        : null;
    
    const topDrinkers = sortedByAlc
      .filter((s) => s.alcoholic > 0)
      .slice(0, 3)
      .map((s) => ({ name: s.name, emoji: s.emoji, count: s.alcoholic }));

    const autoBingo = {
      five_same: sessionsArr.some((s) => Object.values(s.byBev).some((c) => c >= 5)),
      ten_waters: totalWater >= 10,
      zero_alcohol: sessionsArr.some((s) => s.water >= 1 && s.alcoholic === 0),
      four_distinct: sessionsArr.some((s) => Object.keys(s.byBev).length >= 4),
    };

    const lastOwnRegistration = sessionId
      ? activeRegs.find((r) => r.session_id === sessionId) ?? null
      : null;

    const recentFeed = activeRegs.slice(0, 8).map((r) => ({
      id: r.id,
      beverage_id: r.beverage_id,
      user_name: r.user_name ?? null,
      user_emoji: r.user_emoji ?? null,
      created_at: r.created_at,
    }));

    return NextResponse.json({
      event: {
        id: event.id,
        name: event.name,
        timezone: event.timezone,
        official_start: event.official_start,
        h1_end: event.h1_end,
        official_end: event.official_end,
        after_end: event.after_end,
        after_enabled: event.after_enabled,
        registration_open: event.registration_open,
        current_identity_code: isSimulation ? event.sim_identity_code : event.current_identity_code,
        current_identity_label: isSimulation ? event.sim_identity_label : event.current_identity_label,
        current_identity_reason: isSimulation ? event.sim_identity_reason : event.current_identity_reason,
        bingo_state: (event.bingo_state as Record<string, boolean>) ?? {},
      },
      beverages: beverages ?? [],
      stats: {
        totalAlcoholic,
        totalWater,
        totalValid: totalAlcoholic + totalWater,
        activeSessions: sessionStats.size,
        countsByBeverage,
      },
      ownCountsByBeverage,
      topDrinkers,
      challengeHighlights: {
        leader: leader ? { name: leader.name, emoji: leader.emoji, count: leader.alcoholic } : null,
        quietest: quietest ? { name: quietest.name, emoji: quietest.emoji, count: quietest.alcoholic } : null,
      },
      
      autoBingo,
      recentFeed,
      lastOwnRegistration,
      isSimulation,
      serverNow: new Date().toISOString(),
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error interno al cargar el evento.' }, { status: 500 });
  }
}
