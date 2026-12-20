import { createClient } from '@supabase/supabase-js';

const jsonError = (message, status) => Response.json({ error: message }, { status });

export async function POST(request) {
  const authorization = request.headers.get('authorization');
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return jsonError('Sign in as the main admin to create accounts.', 401);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !publishableKey) return jsonError('Supabase is not configured on the server.', 503);

  let credentials;
  try {
    credentials = await request.json();
  } catch {
    return jsonError('Provide a valid email address and password.', 400);
  }

  if (!credentials || typeof credentials !== 'object' || Array.isArray(credentials)) {
    return jsonError('Provide a valid email address and password.', 400);
  }

  const email = typeof credentials.email === 'string' ? credentials.email.trim().toLowerCase() : '';
  const password = typeof credentials.password === 'string' ? credentials.password : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError('Enter a valid email address for the login ID.', 400);
  }
  if (password.length < 8) {
    return jsonError('Use a password with at least 8 characters.', 400);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData.user) return jsonError('Your session is invalid or has expired. Sign in again.', 401);

  const { data: profile, error: profileError } = await userClient
    .from('profiles')
    .select('role')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (profileError) return jsonError('Unable to verify your admin permissions.', 500);
  if (profile?.role !== 'main_admin') return jsonError('Only the main admin can manage sub-admin accounts.', 403);
  if (!secretKey) {
    return jsonError('Set SUPABASE_SERVICE_ROLE_KEY in the server environment to create sub-admin accounts.', 503);
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: existingProfile, error: existingProfileError } = await adminClient
    .from('profiles')
    .select('id, role')
    .eq('email', email)
    .maybeSingle();
  if (existingProfileError) return jsonError('Unable to check the requested login ID.', 500);
  if (existingProfile && existingProfile.role !== 'sub_admin') {
    return jsonError('That email is already used by an account that is not a sub-admin.', 409);
  }

  if (existingProfile) {
    const { error } = await adminClient.auth.admin.updateUserById(existingProfile.id, {
      password,
      email_confirm: true,
    });
    if (error) return jsonError(error.message, 400);
    return Response.json({ email, updated: true });
  }

  const { data: existingInvite, error: inviteLookupError } = await adminClient
    .from('staff_invites')
    .select('role')
    .eq('email', email)
    .maybeSingle();
  if (inviteLookupError) return jsonError('Unable to prepare the sub-admin account.', 500);
  if (existingInvite && existingInvite.role !== 'sub_admin') {
    return jsonError('That email is already reserved for another staff role.', 409);
  }

  const { error: inviteError } = await adminClient
    .from('staff_invites')
    .upsert({ email, role: 'sub_admin' }, { onConflict: 'email' });
  if (inviteError) return jsonError('Unable to prepare the sub-admin account.', 500);

  const { error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createError) {
    if (!existingInvite) {
      const { error: cleanupError } = await adminClient.from('staff_invites').delete().eq('email', email);
      if (cleanupError) return jsonError('Account creation failed, and its temporary invite could not be removed.', 500);
    }
    return jsonError(createError.message, 400);
  }

  return Response.json({ email, updated: false }, { status: 201 });
}
