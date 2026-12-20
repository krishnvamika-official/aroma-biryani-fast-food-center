# Aroma Biryani & Bombay Spl Chinese Food

## Local development

1. Copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the Supabase project's API Keys settings.
3. Apply the SQL migration in `supabase/migrations/` using the Supabase SQL Editor.
4. Run `npm install` and `npm run dev`, then open `http://localhost:3000`.

The main admin email is pre-invited by the migration. On `/admin/login`, create its Supabase Auth account with a new password. Delivery partners must first be invited by the main admin, then create their own Supabase Auth account from the delivery login page.

Products, settings, orders, staff profiles, price history, and activity history are stored in Supabase. Row-level security protects staff data and orders; guest order tracking uses a private tracking token stored in that customer's browser.

To migrate data from the old browser-based version, sign in as the main admin on the same browser and origin that contains the saved data, then choose **Import this browser's data** on the Sales / Orders tab. Legacy partner password hashes are not imported; each partner must create a new Supabase Auth password.

Never commit `.env.local` or Supabase secret keys. Only the publishable key belongs in `NEXT_PUBLIC_` configuration.
