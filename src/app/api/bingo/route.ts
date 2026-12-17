import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase-server';

export async function POST(req: NextRequest) {
  try {
    const { eventToken, cellId, checked } = await req.json();
    if (!eventToken || !cellId || typeof checked !== 'boolean') {
      return NextResponse.json({ error: 'Datos incompletos.' }, { status: 400 });
    }

    const supabase = getSupabaseServer();
    const { data: event, error: evErr } = await supabase
      .from('events')
      .select('id, bingo_state')
      .eq('access_token', eventToken)
      .single();

    if (evErr || !event) {
      return NextResponse.json({ error: 'Evento inválido.' }, { status: 404 });
    }

    const current = (event.bingo_state && typeof event.bingo_state === 'object'
      ? event.bingo_state
      : {}) as Record<string, boolean>;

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
