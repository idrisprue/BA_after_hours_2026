import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase-server';
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  hashIp,
  isAdminAuthenticated,
  verifyPin,
} from '@/lib/admin-auth';

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 10;

export async function GET() {
  const authed = await isAdminAuthenticated();
  return NextResponse.json({ authenticated: authed });
}

export async function POST(req: NextRequest) {
  try {
    const { pin } = await req.json();
    if (!pin || typeof pin !== 'string') {
      return NextResponse.json({ error: 'Ingresá el PIN.' }, { status: 400 });
    }

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const ipKey = hashIp(ip);
    const supabase = getSupabaseServer();

    const { data: attemptRow } = await supabase
      .from('admin_auth_attempts')
      .select('*')
      .eq('ip_hash', ipKey)
      .maybeSingle();

    if (attemptRow?.locked_until && new Date(attemptRow.locked_until).getTime() > Date.now()) {
      return NextResponse.json(
        { error: 'Demasiados intentos fallidos. Probá de nuevo en unos minutos.' },
        { status: 429 }
      );
    }

    if (!verifyPin(pin)) {
      const nextAttempts = (attemptRow?.attempts ?? 0) + 1;
      const lockedUntil =
        nextAttempts >= MAX_ATTEMPTS
          ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString()
          : null;

      await supabase.from('admin_auth_attempts').upsert({
        ip_hash: ipKey,
        attempts: nextAttempts >= MAX_ATTEMPTS ? 0 : nextAttempts,
        locked_until: lockedUntil,
        updated_at: new Date().toISOString(),
      });

      return NextResponse.json({ error: 'PIN incorrecto.' }, { status: 401 });
    }

    // Reset de intentos al autenticar
    await supabase.from('admin_auth_attempts').delete().eq('ip_hash', ipKey);

    const token = createAdminSessionToken();
    const res = NextResponse.json({ authenticated: true });
    res.cookies.set(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 12 * 60 * 60,
    });
    return res;
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error de autenticación.' }, { status: 500 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.delete(ADMIN_COOKIE_NAME);
  return res;
}
