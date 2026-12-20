import { supabase } from '@/lib/supabase';

export const normalizeEmail = (email) => email.trim().toLowerCase();

export async function authenticatePartner(email, password, expectedRole) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });
  if (error) throw error;

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, role, created_at')
    .eq('id', data.user.id)
    .single();

  if (profileError) {
    await supabase.auth.signOut();
    throw profileError;
  }

  if (profile.role !== expectedRole) {
    await supabase.auth.signOut();
    return null;
  }

  return {
    id: profile.id,
    email: profile.email,
    role: profile.role,
    createdAt: profile.created_at,
  };
}

export async function registerPartner(email, password, expectedRole) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data, error } = await supabase.auth.signUp({
    email: normalizeEmail(email),
    password,
  });
  if (error) throw error;
  if (!data.session) return { needsConfirmation: true };

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .single();

  if (profileError) throw profileError;
  if (profile.role !== expectedRole) {
    await supabase.auth.signOut();
    return null;
  }

  return { needsConfirmation: false };
}
