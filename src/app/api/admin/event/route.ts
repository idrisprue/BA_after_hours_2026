import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase-server';
import { isAdminAuthenticated } from '@/lib/admin-auth';

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }

  const supabase = getSupabaseServer();
  const { data: event, error } = await supabase
    .from('events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  if (error || !event) {
    return NextResponse.json(
      { error: 'No hay evento configurado.', detail: error?.message || 'Sin fila' },
      { status: 404 }
    );
  }

  return NextResponse.json({ event });
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { eventId, official_start, h1_end, official_end, after_end, after_enabled, registration_open } = body;

    const supabase = getSupabaseServer();
    const { data: prev } = await supabase.from('events').select('*').eq('id', eventId).single();
    if (!prev) return NextResponse.json({ error: 'Evento no encontrado.' }, { status: 404 });

    const updates: Record<string, unknown> = {};
    if (official_start !== undefined) updates.official_start = official_start;
    if (h1_end !== undefined) updates.h1_end = h1_end;
    if (official_end !== undefined) updates.official_end = official_end;
    if (after_end !== undefined) updates.after_end = after_end;
    if (after_enabled !== undefined) updates.after_enabled = Boolean(after_enabled);
    if (registration_open !== undefined) updates.registration_open = Boolean(registration_open);

    const { data: updated, error } = await supabase
      .from('events')
      .update(updates)
      .eq('id', eventId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: 'No se pudo actualizar el evento.' }, { status: 500 });
    }

    await supabase.from('audit_logs').insert({
      event_id: eventId,
      action: 'UPDATE_EVENT_CONFIG',
      target_id: eventId,
      previous_value: {
        official_start: prev.official_start,
        h1_end: prev.h1_end,
        official_end: prev.official_end,
        after_end: prev.after_end,
        after_enabled: prev.after_enabled,
        registration_open: prev.registration_open,
      },
      new_value: updates,
      actor: 'admin',
    });

    return NextResponse.json({ event: updated });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error al guardar cambios.' }, { status: 500 });
  }
}
