import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase-server';
import { isAdminAuthenticated } from '@/lib/admin-auth';
import { resolvePhase } from '@/lib/phases';
import { evaluateTeamIdentity, shouldUpdateGlobalIdentity, BeverageCount } from '@/lib/identity-engine';

async function recomputeGlobalIdentity(
  supabase: ReturnType<typeof getSupabaseServer>,
  event: Record<string, unknown>,
  isSimulation: boolean,
  nowDate: Date
) {
  const eventId = event.id as string;
  const { data: beverages } = await supabase
    .from('beverages')
    .select('id, slug, name, is_alcoholic, is_water')
    .eq('event_id', eventId);

  const { data: regs } = await supabase
    .from('beverage_registrations')
    .select('beverage_id')
    .eq('event_id', eventId)
    .eq('is_simulation', isSimulation)
    .eq('status', 'active');

  const countMap = new Map<string, number>();
  for (const r of regs ?? []) {
    countMap.set(r.beverage_id, (countMap.get(r.beverage_id) ?? 0) + 1);
  }

  const bevCounts: BeverageCount[] = (beverages ?? []).map((b) => ({
    slug: b.slug,
    name: b.name,
    count: countMap.get(b.id) ?? 0,
    isWater: b.is_water,
    isAlcoholic: b.is_alcoholic,
  }));

  const nextIdentity = evaluateTeamIdentity(bevCounts);
  const currentCode = (isSimulation ? event.sim_identity_code : event.current_identity_code) as string;
  const lastUpdatedAt = (isSimulation ? event.sim_identity_updated_at : event.identity_updated_at) as string | null;

  if (shouldUpdateGlobalIdentity(currentCode, nextIdentity.code, lastUpdatedAt, nowDate.getTime())) {
    const updateFields = isSimulation
      ? {
          sim_identity_code: nextIdentity.code,
          sim_identity_label: nextIdentity.label,
          sim_identity_reason: nextIdentity.reason,
          sim_identity_updated_at: nowDate.toISOString(),
        }
      : {
          current_identity_code: nextIdentity.code,
          current_identity_label: nextIdentity.label,
          current_identity_reason: nextIdentity.reason,
          identity_updated_at: nowDate.toISOString(),
        };

    await supabase.from('events').update(updateFields).eq('id', eventId);
    await supabase.from('identity_history').insert({
      event_id: eventId,
      identity_code: nextIdentity.code,
      identity_label: nextIdentity.label,
      reason: nextIdentity.reason,
      is_simulation: isSimulation,
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      eventToken,
      beverageId,
      sessionId,
      idempotencyKey,
      isSimulation = false,
      simulatedNow,
      userName,
      userEmoji,
    } = body;

    if (!eventToken || !beverageId || !sessionId || !idempotencyKey) {
      return NextResponse.json({ error: 'Datos incompletos.' }, { status: 400 });
    }

    if (isSimulation) {
      const authed = await isAdminAuthenticated();
      if (!authed) {
        return NextResponse.json({ error: 'Simulación solo permitida para Admin.' }, { status: 403 });
      }
    }

    const supabase = getSupabaseServer();

    const { data: event, error: evErr } = await supabase
      .from('events')
      .select('*')
      .eq('access_token', eventToken)
      .single();

    if (evErr || !event) {
      return NextResponse.json({ error: 'Evento inválido.' }, { status: 404 });
    }

    if (!event.registration_open && !isSimulation) {
      return NextResponse.json({ error: 'El registro está cerrado en este momento.' }, { status: 403 });
    }

    const effectiveNow = isSimulation && simulatedNow ? new Date(simulatedNow) : new Date();
    const phase = resolvePhase(effectiveNow, event);

    // Idempotencia: evita duplicados por doble tap o reintento de red
    const { data: existing } = await supabase
      .from('beverage_registrations')
      .select('id, beverage_id, phase, created_at, user_name, user_emoji')
      .eq('event_id', event.id)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ registration: existing, deduplicated: true });
    }

    const cleanName = typeof userName === 'string' ? userName.trim().slice(0, 24) || null : null;
    const cleanEmoji = typeof userEmoji === 'string' ? userEmoji.trim().slice(0, 8) || null : null;

    const { data: inserted, error: insErr } = await supabase
      .from('beverage_registrations')
      .insert({
        event_id: event.id,
        beverage_id: beverageId,
        session_id: sessionId,
        idempotency_key: idempotencyKey,
        phase,
        is_simulation: Boolean(isSimulation),
        status: 'active',
        created_at: effectiveNow.toISOString(),
        user_name: cleanName,
        user_emoji: cleanEmoji,
      })
      .select('id, beverage_id, phase, created_at, user_name, user_emoji')
      .single();

    if (insErr) {
      console.error(insErr);
      return NextResponse.json({ error: 'No se pudo registrar la bebida.' }, { status: 500 });
    }

    await recomputeGlobalIdentity(supabase, event, Boolean(isSimulation), effectiveNow);

    return NextResponse.json({ registration: inserted, deduplicated: false });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error interno al registrar.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json();
    const { eventToken, registrationId, sessionId, isSimulation = false } = body;

    if (!eventToken || !registrationId || !sessionId) {
      return NextResponse.json({ error: 'Datos incompletos para deshacer.' }, { status: 400 });
    }

    const supabase = getSupabaseServer();
    const { data: event } = await supabase
      .from('events')
      .select('*')
      .eq('access_token', eventToken)
      .single();

    if (!event) {
      return NextResponse.json({ error: 'Evento inválido.' }, { status: 404 });
    }

    const { data: updated, error } = await supabase
      .from('beverage_registrations')
      .update({ status: 'undone' })
      .eq('id', registrationId)
      .eq('event_id', event.id)
      .eq('session_id', sessionId)
      .eq('status', 'active')
      .select('id')
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: 'No se encontró un registro activo propio para deshacer.' }, { status: 404 });
    }

    await recomputeGlobalIdentity(supabase, event, Boolean(isSimulation), new Date());

    return NextResponse.json({ undone: true, id: updated.id });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error interno al deshacer.' }, { status: 500 });
  }
}
