import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase-server';
import { isAdminAuthenticated } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }

  const eventId = req.nextUrl.searchParams.get('eventId');
  const isSimulation = req.nextUrl.searchParams.get('sim') === '1';

  const supabase = getSupabaseServer();
  const { data: regs } = await supabase
    .from('beverage_registrations')
    .select('id, beverage_id, phase, status, created_at, is_simulation, beverages(name, icon)')
    .eq('event_id', eventId)
    .eq('is_simulation', isSimulation)
    .order('created_at', { ascending: false })
    .limit(40);

  const { data: audits } = await supabase
    .from('audit_logs')
    .select('*')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
    .limit(25);

  return NextResponse.json({ registrations: regs ?? [], audits: audits ?? [] });
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }

  const { eventId, registrationId, reason = 'Corrección administrativa' } = await req.json();
  const supabase = getSupabaseServer();

  const { data: prev } = await supabase
    .from('beverage_registrations')
    .select('*')
    .eq('id', registrationId)
    .single();

  if (!prev) {
    return NextResponse.json({ error: 'Registro no encontrado.' }, { status: 404 });
  }

  await supabase
    .from('beverage_registrations')
    .update({ status: 'admin_removed' })
    .eq('id', registrationId);

  await supabase.from('audit_logs').insert({
    event_id: eventId,
    action: 'ADMIN_REMOVE_REGISTRATION',
    target_id: registrationId,
    previous_value: { status: prev.status, beverage_id: prev.beverage_id, is_simulation: prev.is_simulation },
    new_value: { status: 'admin_removed', reason },
    actor: 'admin',
  });

  return NextResponse.json({ removed: true });
}

export async function POST(req: NextRequest) {
  // Limpiar únicamente los datos del modo simulación
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }

  const { eventId } = await req.json();
  const supabase = getSupabaseServer();

  await supabase
    .from('beverage_registrations')
    .delete()
    .eq('event_id', eventId)
    .eq('is_simulation', true);

  await supabase
    .from('identity_history')
    .delete()
    .eq('event_id', eventId)
    .eq('is_simulation', true);

  await supabase
    .from('events')
    .update({
      sim_identity_code: 'insufficient_data',
      sim_identity_label: 'Estamos analizando los datos',
      sim_identity_reason: 'Muestra insuficiente.',
      sim_identity_updated_at: null,
    })
    .eq('id', eventId);

  await supabase.from('audit_logs').insert({
    event_id: eventId,
    action: 'RESET_SIMULATION_DATA',
    target_id: eventId,
    previous_value: null,
    new_value: { cleared: true },
    actor: 'admin',
  });

  return NextResponse.json({ reset: true });
}
