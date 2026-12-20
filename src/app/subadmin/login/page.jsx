'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/lib/store';
import { authenticatePartner, registerPartner } from '@/lib/partnerAuth';

export default function SubAdminLogin() {
  const router = useRouter();
  const store = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState('signin');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'signup') {
        const result = await registerPartner(email, password, 'sub_admin');
        if (!result) {
          setError('This email has not been invited by the main admin.');
        } else if (result.needsConfirmation) {
          setNotice('Check your email to confirm the account, then sign in.');
        } else {
          router.push('/subadmin');
        }
      } else {
        const partner = await authenticatePartner(email, password, 'sub_admin');
        if (!partner) {
          setError('This account is not an invited delivery partner.');
          return;
        }
        router.push('/subadmin');
      }
    } catch (authError) {
      setError(authError.message || 'Unable to authenticate with Supabase.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-orange-50 to-amber-100 p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl">
        <div className="mb-6 text-center">
          <span className="text-5xl">🛵</span>
          <h1 className="mt-3 text-2xl font-black">Delivery Partner Login</h1>
          <p className="mt-2 text-sm text-slate-500">Sign in to view and complete your deliveries.</p>
        </div>
        {store.storageError && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{store.storageError}</p>}
        {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">{notice}</p>}
        <label className="block text-sm font-bold">Email
          <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="Email" />
        </label>
        <label className="mt-4 block text-sm font-bold">Password
          <input required minLength={8} type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="Password" />
        </label>
        <button disabled={busy || !store.isConfigured} className="mt-5 w-full rounded-xl bg-orange-600 p-3 font-black text-white disabled:opacity-60">
          {busy ? 'Please wait…' : mode === 'signup' ? 'Create invited account' : 'Sign in to delivery portal'}
        </button>
        <button type="button" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(''); setNotice(''); }} className="mt-4 w-full text-center text-sm font-bold text-orange-700">
          {mode === 'signup' ? 'Already registered? Sign in' : 'First time? Create your invited account'}
        </button>
      </form>
    </main>
  );
}
