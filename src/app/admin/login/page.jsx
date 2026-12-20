'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { authenticatePartner } from '@/lib/partnerAuth';
import { useStore } from '@/lib/store';

export default function AdminLogin() {
  const router = useRouter();
  const store = useStore();
  const [email, setEmail] = useState('aromabiryanibombaysplchinesefo@gmail.com');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const profile = await authenticatePartner(email, password, 'main_admin');
      if (!profile) {
        setError('This account is not authorized as the main admin.');
        return;
      }
      router.push('/admin');
    } catch (authError) {
      setError(authError.message || 'Unable to authenticate with Supabase.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-orange-50 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-7 shadow-xl">
        <h1 className="text-2xl font-black">Main Admin Login</h1>
        <p className="mt-2 text-sm text-slate-500">Sign in securely with your Supabase account.</p>
        {store.storageError && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{store.storageError}</p>}
        {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</p>}
        <label className="mt-5 block text-sm font-bold">Email
          <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border p-3" />
        </label>
        <label className="mt-4 block text-sm font-bold">Password
          <input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="Password" />
        </label>
        <button disabled={busy || !store.isConfigured} className="mt-4 w-full rounded-xl bg-orange-600 p-3 font-bold text-white disabled:opacity-60">
          {busy ? 'Please wait…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
