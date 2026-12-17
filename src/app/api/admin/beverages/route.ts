import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase-server';
import { isAdminAuthenticated } from '@/lib/admin-auth';

export async function POST(req: NextRequest) {
  try {
    const authed = await isAdminAuthenticated();
    if (!authed) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 403 });
    }

    const { name, icon, isAlcoholic } = await req.json();
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 32) : '';
    const cleanIcon = typeof icon === 'string' && icon.trim() ? icon.trim().slice(0, 4) : '🍹';

    if (!cleanName) {
      return NextResponse.json({ error: 'Falta el nombre del trago.' }, { status: 400 });
    }

    const supabase = getSupabaseServer();
    const { data: event, error: evErr } = await supabase
      .from('events')
      .select('id')
      .limit(1)
      .single();

    if (evErr || !event) {
      return NextResponse.json({ error: 'Evento no encontrado.' }, { status: 404 });
    }

    const slug =
      cleanName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') +
      '-' +
      Date.now().toString().slice(-4);

    const { data: inserted, error: insErr } = await supabase
      .from('beverages')
      .insert({
        event_id: event.id,
        slug,
        name: cleanName,
        icon: cleanIcon,
        is_alcoholic: Boolean(isAlcoholic),
        is_water: false,
        active: true,
        sort_order: 50,
      })
      .select()
      .single();

    if (insErr) {
      console.error(insErr);
      return NextResponse.json({ error: 'No se pudo agregar el trago.' }, { status: 500 });
    }

    return NextResponse.json({ beverage: inserted });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error interno.' }, { status: 500 });
  }
}
