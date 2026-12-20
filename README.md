# Aroma Biryani & Bombay Spl Chinese Food

## Local development

1. Copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the Supabase project's API Keys settings. To create or reset delivery partner accounts from the admin dashboard, also set the Supabase `service_role` key as the server-only `SUPABASE_SERVICE_ROLE_KEY` environment variable.
3. Apply the SQL migration in `supabase/migrations/` using the Supabase SQL Editor.
4. Run `npm install` and `npm run dev`, then open `http://localhost:3000`.

The main admin email is pre-invited by the migration. Create its Supabase Auth account once, then sign in at `/admin/login`. The main admin creates delivery partner accounts from the **Sub-Admins** tab by setting an email login ID and password; accounts are confirmed by Supabase immediately, without email verification. Partners sign in at `/delivery/login`.

Products, settings, orders, staff profiles, price history, and activity history are stored in Supabase. Row-level security protects staff data and orders; guest order tracking uses a private tracking token stored in that customer's browser. Delivered orders stay visible in the order lists as read-only records, without delivery actions or an active-order badge.

To migrate data from the old browser-based version, sign in as the main admin on the same browser and origin that contains the saved data, then choose **Import this browser's data** on the Sales / Orders tab. Legacy partner password hashes are not imported; create new credentials for those partners in the **Sub-Admins** tab.

Never commit `.env.local` or Supabase secret keys. Only the publishable key belongs in `NEXT_PUBLIC_` configuration; set the secret/service-role key in the server environment (including Vercel Production) to enable admin account management.
