import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'BA After Hours 2026',
  description: 'Porque evidentemente no sabemos juntarnos sin generar un dashboard.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#07090e',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR">
      <body className="antialiased selection:bg-sky-400/30">
        <div className="liquid-bg" />
        {children}
      </body>
    </html>
  );
}
