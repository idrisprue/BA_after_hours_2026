import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <div className="glass-card w-full rounded-3xl p-8">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-sky-300/80">
          Acceso privado
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
          BA After Hours 2026
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-white/65">
          Porque evidentemente no sabemos juntarnos sin generar un dashboard.
        </p>
        <p className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-4 text-xs text-white/70">
          Escaneá el QR del evento o abrí el enlace privado compartido con el equipo para entrar.
        </p>
        <div className="mt-6">
          <Link
            href="/admin"
            className="text-xs text-white/40 underline decoration-white/20 underline-offset-4 hover:text-white/70"
          >
            Acceso administración
          </Link>
        </div>
      </div>
    </main>
  );
}
