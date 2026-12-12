# BA After Hours 2026 (P0)

> *Porque evidentemente no sabemos juntarnos sin generar un dashboard.*

Aplicación web mobile-first construida con **Next.js (App Router) + Supabase (PostgreSQL + Realtime) + Vercel**, con estética **Apple Liquid Glass**.

## Qué incluye esta entrega P0
- Acceso privado por enlace/QR (`/e/[token]`) sin cuentas ni rankings individuales.
- Registro en 1 tap de las 9 bebidas configurables con idempotencia, feedback táctil, *Undo* propio y mensajes rotativos de *Agua táctica*.
- *Ambiente del equipo* (7 estados narrativos sin barra de progreso) + *Evolución horaria* (`America/Argentina/Buenos_Aires`) + banners de foto inicial/final activados exclusivamente por horario.
- Motor determinístico de *Identidades colectivas* con cooldown global de 5 minutos, prioridad de hidratación (`30–49.99%` BA funcionales, `>= 50%` La máquina corporativa) y manejo de empates.
- Panel `/admin` protegido por PIN hasheado en backend (`scrypt`), rate limiting, cookie `HttpOnly`, edición de horarios sin redespliegue, auditoría en `audit_logs` y **Modo Simulación** totalmente aislado de producción.

## Paso a paso para ponerla online ($0)

### 1. Base de datos en Supabase
1. Creá un proyecto gratuito en [supabase.com](https://supabase.com).
2. Abrí **SQL Editor**, pegá y ejecutá `supabase/schema.sql`.
3. Abrí `supabase/seed.sql`, cambiá el `access_token` (el secreto del QR) y las fechas al día de la fiesta, y ejecutalo en **SQL Editor**.
4. En **Project Settings → API**, copiá:
   - `Project URL`
   - `anon public key`
   - `service_role secret key`

### 2. Instalar y generar el PIN de Admin
```bash
npm install
npm run gen-pin -- 1234
```
Esto imprime `ADMIN_PIN_HASH` y `ADMIN_SESSION_SECRET`. Copiá `.env.local.example` a `.env.local` y pegá las 5 variables.

### 3. Probar en local
```bash
npm run dev
```
- App del equipo: `http://localhost:3000/e/ba2026-privado-x9k2`
- Panel Admin y Simulador: `http://localhost:3000/admin`

### 4. Desplegar en Vercel
1. Subí esta carpeta a un repositorio privado en GitHub.
2. En [vercel.com](https://vercel.com), importá el repositorio.
3. Cargá las 5 variables de entorno (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PIN_HASH`, `ADMIN_SESSION_SECRET`).
4. Hacé clic en **Deploy** y generá el QR apuntando a `https://tu-app.vercel.app/e/TU_TOKEN`.
