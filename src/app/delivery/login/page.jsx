'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/lib/store';
import { authenticatePartner, registerPartner } from '@/lib/partnerAuth';

export default function DeliveryLogin() {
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
          router.push('/delivery');
        }
      } else {
        const partner = await authenticatePartner(email, password, 'sub_admin');
        if (!partner) {
          setError('This account is not an invited delivery partner.');
          return;
        }
        router.push('/delivery');
      }
    } catch (authError) {
      setError(authError.message || 'Unable to authenticate with Supabase.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-orange-50 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-7 shadow-xl">
        <h1 className="text-2xl font-black">Delivery Partner</h1>
        <p className="mt-2 text-sm text-slate-500">Sign in with your invited Supabase account.</p>
        {store.storageError && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{store.storageError}</p>}
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</p>}
        {notice && <p role="status" className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</p>}
        <label className="mt-5 block text-sm font-bold">Email
          <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="Email" />
        </label>
        <label className="mt-3 block text-sm font-bold">Password
          <input required minLength={8} type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border p-3" placeholder="Password" />
        </label>
        <button disabled={busy || !store.isConfigured} className="mt-4 w-full rounded-xl bg-orange-600 p-3 font-bold text-white disabled:opacity-60">
          {busy ? 'Please wait…' : mode === 'signup' ? 'Create invited account' : 'Sign in'}
        </button>
        <button type="button" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(''); setNotice(''); }} className="mt-4 w-full text-sm font-bold text-orange-700">
          {mode === 'signup' ? 'Already registered? Sign in' : 'First time? Create your invited account'}
        </button>
      </form>
    </main>
  );
}
