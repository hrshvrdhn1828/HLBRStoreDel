import { redirect } from 'next/navigation';
import Header from '@/components/Header';
import LiveDeliveries from '@/components/LiveDeliveries';
import { getCurrentRider } from '@/lib/auth/rider';
import { dutyCheckOn } from '@/lib/dutyCheckOn';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // The proxy only checks the cookie is present; this is the real gate for every page.
  const rider = await getCurrentRider();
  if (!rider) redirect('/login');

  return (
    <div className="flex min-h-screen flex-col">
      <Header name={rider.name} role={rider.substitute ? 'Delivery Substitute' : 'Delivery Exec.'} availability={dutyCheckOn()} />
      <LiveDeliveries />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
