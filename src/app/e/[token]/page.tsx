import EventClient from '@/components/EventClient';

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ sim?: string; simTime?: string }>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  return (
    <EventClient
      token={token}
      simMode={sp.sim === '1'}
      simTimeIso={sp.simTime}
    />
  );
}
