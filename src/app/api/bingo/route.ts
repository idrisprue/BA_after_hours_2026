import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase-server';
import { isAdminAuthenticated } from '@/lib/admin-auth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { eventToken, cellId, checked, customLabels } = body;

    const supabase = getSupabaseServer();

    // Si viene customLabels, es edición desde /admin
    if (customLabels && typeof customLabels === 'object') {
      const authed = await isAdminAuthenticated();
      if (!authed) {
        return NextResponse.json({ error: 'No autorizado.' }, { status: 403 });
      }

      const { data: event, error: evErr } = await supabase
        .from('events')
        .select('id, bingo_state')
        .limit(1)
        .single();

      if (evErr || !event) {
        return NextResponse.json({ error: 'Evento no encontrado.' }, { status: 404 });
      }

      const current =
        event.bingo_state && typeof event.bingo_state === 'object'
          ? (event.bingo_state as Record<string, unknown>)
          : {};

      const nextState = { ...current, custom_labels: customLabels };

      const { error: upErr } = await supabase
        .from('events')
        .update({ bingo_state: nextState })
        .eq('id', event.id);

      if (upErr) {
        return NextResponse.json({ error: 'No se pudo guardar el bingo.' }, { status: 500 });
      }
      return NextResponse.json({ bingo_state: nextState });
    }

    // Flujo normal: tildar/destildar una casilla
    if (!eventToken || !cellId || typeof checked !== 'boolean') {
      return NextResponse.json({ error: 'Datos incompletos.' }, { status: 400 });
    }

    const { data: event, error: evErr } = await supabase
      .from('events')
      .select('id, bingo_state')
      .eq('access_token', eventToken)
      .single();

    if (evErr || !event) {
      return NextResponse.json({ error: 'Evento inválido.' }, { status: 404 });
    }

    const current =
      event.bingo_state && typeof event.bingo_state === 'object'
        ? (event.bingo_state as Record<string, unknown>)
        : {};

    const nextState = { ...current, [cellId]: checked };

    const { error: upErr } = await supabase
      .from('events')
      .update({ bingo_state: nextState })
      .eq('id', event.id);

    if (upErr) {
      console.error(upErr);
      return NextResponse.json({ error: 'No se pudo actualizar el bingo.' }, { status: 500 });
    }

    return NextResponse.json({ bingo_state: nextState });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error interno.' }, { status: 500 });
  }
}
