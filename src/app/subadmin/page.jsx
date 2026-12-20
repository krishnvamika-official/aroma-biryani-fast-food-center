'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';

export default function SubAdminLanding() {
  const router = useRouter();
  const store = useStore();

  useEffect(() => {
    if (!store.ready) return;
    if (store.profile?.role !== 'sub_admin') router.replace('/subadmin/login');
  }, [router, store.profile, store.ready]);

  const authorized = store.ready && store.profile?.role === 'sub_admin';
  if (!authorized) return null;
  const partner = store.profile.email;

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-orange-50 to-amber-100 p-4">
      <section className="w-full max-w-lg rounded-3xl bg-white p-7 text-center shadow-xl">
        <span className="text-6xl">🛵</span>
        <p className="mt-5 text-xs font-bold uppercase tracking-widest text-orange-600">Aroma Delivery Partner</p>
        <h1 className="mt-2 text-3xl font-black">Welcome back!</h1>
        <p className="mt-3 text-slate-500">{partner}</p>
        <p className="mt-5 text-sm leading-6 text-slate-600">Open your delivery dashboard to accept ready orders, navigate with Google Maps and update delivery status.</p>
        <button onClick={() => router.push('/delivery')} className="mt-6 w-full rounded-xl bg-orange-600 p-4 font-black text-white">Open My Deliveries</button>
        <button onClick={async () => { await supabase?.auth.signOut(); router.push('/subadmin/login'); }} className="mt-3 text-sm font-bold text-slate-500">Sign out</button>
      </section>
    </main>
  );
}
