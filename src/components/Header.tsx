'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function Header({ name, role, availability }: { name: string; role: string; availability: boolean }) {
  const router = useRouter();

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-10 border-b border-grass-100 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
        <span className="text-lg font-bold text-grass-500"><span className="text-stone-700">HLBR</span> Store.</span>
        <nav className="ml-auto mr-3 flex gap-3 text-sm font-semibold text-stone-600">
          <Link href="/" className="hover:text-grass-700">Orders</Link>
          <Link href="/earnings" className="hover:text-grass-700">Earnings</Link>
          {availability && <Link href="/availability" className="hover:text-grass-700">Availability</Link>}
        </nav>
        <button
          onClick={handleLogout}
          className="rounded-md border border-stone-200 px-3 py-1.5 text-sm text-stone-500 hover:border-grass-300 hover:text-grass-700"
        >
          Logout
        </button>
      </div>
      <p className="mx-auto max-w-4xl truncate px-4 pb-2 text-sm text-stone-500">
        <b className="text-stone-700">{name}</b> · {role}
      </p>
    </header>
  );
}
