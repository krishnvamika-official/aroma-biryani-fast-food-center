create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  role text not null check (role in ('main_admin', 'sub_admin', 'customer')),
  created_at timestamptz not null default now()
);

create table public.staff_invites (
  email text primary key,
  role text not null check (role in ('main_admin', 'sub_admin')),
  created_at timestamptz not null default now()
);

insert into public.staff_invites (email, role)
values ('aromabiryanibombaysplchinesefo@gmail.com', 'main_admin')
on conflict (email) do nothing;

create table public.products (
  id text primary key,
  name text not null,
  category text not null,
  price numeric not null check (price >= 0),
  available boolean not null default true,
  veg boolean not null default true,
  customisable boolean not null default false,
  description text not null default '',
  variants jsonb not null default '[]'::jsonb,
  image text not null default '',
  deleted boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.orders (
  id text primary key,
  tracking_token uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  customer jsonb not null,
  items jsonb not null,
  total numeric not null check (total > 0),
  payment_mode text not null check (payment_mode in ('UPI', 'COD')),
  utr text not null default '',
  status text not null default 'Pending'
    check (status in ('Pending', 'Preparing', 'Ready for Pickup', 'Out for Delivery', 'Delivered')),
  delivery_partner text not null default ''
);

create table public.price_logs (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  item text not null,
  old numeric not null,
  next numeric not null,
  actor text not null
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  actor text not null default ''
);

create table public.settings (
  id boolean primary key default true check (id),
  upi_id text not null default 'aroma@upi',
  pickup_address text not null default '11-23-227 Thilak Road, Warangal',
  updated_at timestamptz not null default now()
);

insert into public.settings (id) values (true) on conflict (id) do nothing;

create function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
$$;

create function public.is_main_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_staff_role() = 'main_admin', false)
$$;

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  invited_role text;
begin
  select i.role into invited_role
  from public.staff_invites i
  where lower(i.email) = lower(new.email);

  insert into public.profiles (id, email, role)
  values (
    new.id,
    lower(new.email),
    coalesce(invited_role, 'customer')
  )
  on conflict (id) do update set email = excluded.email;

  if invited_role is not null then
    delete from public.staff_invites where lower(email) = lower(new.email);
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

create function public.guard_order_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.current_staff_role() = 'sub_admin' then
    if old.status = 'Ready for Pickup'
      and old.delivery_partner = ''
      and new.delivery_partner = lower(coalesce(auth.jwt() ->> 'email', ''))
      and new.status = 'Out for Delivery'
      and new.id = old.id
      and new.tracking_token = old.tracking_token
      and new.created_at = old.created_at
      and new.customer = old.customer
      and new.items = old.items
      and new.total = old.total
      and new.payment_mode = old.payment_mode
      and new.utr = old.utr then
      return new;
    end if;

    if new.id is distinct from old.id
      or new.tracking_token is distinct from old.tracking_token
      or new.created_at is distinct from old.created_at
      or new.customer is distinct from old.customer
      or new.items is distinct from old.items
      or new.total is distinct from old.total
      or new.payment_mode is distinct from old.payment_mode
      or new.utr is distinct from old.utr
      or new.delivery_partner is distinct from old.delivery_partner
      or lower(new.delivery_partner) <> lower(coalesce(auth.jwt() ->> 'email', ''))
      or new.status not in ('Out for Delivery', 'Delivered') then
      raise exception 'Delivery partners may only update the status of their assigned orders';
    end if;
  end if;
  return new;
end;
$$;

create trigger guard_order_update_trigger
  before update on public.orders
  for each row execute procedure public.guard_order_update();

create function public.record_order_placed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity_logs (action, details, actor)
  values (
    'Order placed',
    jsonb_build_object('orderId', new.id, 'total', new.total),
    'customer'
  );
  return new;
end;
$$;

create trigger record_order_placed_trigger
  after insert on public.orders
  for each row execute procedure public.record_order_placed();

create function public.track_order(p_order_id text, p_tracking_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id,
    'createdAt', o.created_at,
    'customer', o.customer,
    'items', o.items,
    'total', o.total,
    'paymentMode', o.payment_mode,
    'utr', o.utr,
    'status', o.status,
    'deliveryPartner', o.delivery_partner
  )
  from public.orders o
  where o.id = p_order_id
    and o.tracking_token = p_tracking_token
$$;

alter table public.profiles enable row level security;
alter table public.staff_invites enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.price_logs enable row level security;
alter table public.activity_logs enable row level security;
alter table public.settings enable row level security;

create policy "Profiles are visible to their owner or main admins"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_main_admin());
create policy "Main admins manage profiles"
  on public.profiles for all to authenticated
  using (public.is_main_admin()) with check (public.is_main_admin());

create policy "Main admins manage staff invites"
  on public.staff_invites for all to authenticated
  using (public.is_main_admin()) with check (public.is_main_admin());

create policy "Public can read active products"
  on public.products for select to anon, authenticated
  using (deleted = false or public.is_main_admin());
create policy "Main admins manage products"
  on public.products for all to authenticated
  using (public.is_main_admin()) with check (public.is_main_admin());

create policy "Public can place pending orders"
  on public.orders for insert to anon, authenticated
  with check (
    status = 'Pending'
    and delivery_partner = ''
  );
create policy "Staff can read relevant orders"
  on public.orders for select to authenticated
  using (
    public.is_main_admin()
    or (
      public.current_staff_role() = 'sub_admin'
      and (
        lower(delivery_partner) = lower(coalesce(auth.jwt() ->> 'email', ''))
        or (status = 'Ready for Pickup' and delivery_partner = '')
      )
    )
  );
create policy "Staff can update relevant orders"
  on public.orders for update to authenticated
  using (
    public.is_main_admin()
    or (
      public.current_staff_role() = 'sub_admin'
      and (
        lower(delivery_partner) = lower(coalesce(auth.jwt() ->> 'email', ''))
        or (status = 'Ready for Pickup' and delivery_partner = '')
      )
    )
  )
  with check (
    public.is_main_admin()
    or (
      public.current_staff_role() = 'sub_admin'
      and lower(delivery_partner) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );
create policy "Main admins delete orders"
  on public.orders for delete to authenticated
  using (public.is_main_admin());

create policy "Main admins read price history"
  on public.price_logs for select to authenticated
  using (public.is_main_admin());
create policy "Main admins manage price history"
  on public.price_logs for all to authenticated
  using (public.is_main_admin()) with check (public.is_main_admin());

create policy "Main admins read activity history"
  on public.activity_logs for select to authenticated
  using (public.is_main_admin());
create policy "Staff append activity history"
  on public.activity_logs for insert to authenticated
  with check (
    actor = lower(coalesce(auth.jwt() ->> 'email', ''))
    and public.current_staff_role() in ('main_admin', 'sub_admin')
  );

create policy "Anyone can read shop settings"
  on public.settings for select to anon, authenticated
  using (true);
create policy "Main admins manage shop settings"
  on public.settings for all to authenticated
  using (public.is_main_admin()) with check (public.is_main_admin());

grant usage on schema public to anon, authenticated;
grant select on public.products, public.settings to anon, authenticated;
grant insert on public.orders to anon, authenticated;
grant select, insert, update, delete on public.products, public.settings to authenticated;
grant select, insert, update, delete on public.profiles, public.staff_invites to authenticated;
grant select, insert, update, delete on public.orders to authenticated;
grant select, insert, update, delete on public.price_logs to authenticated;
grant select, insert on public.activity_logs to authenticated;
grant execute on function public.track_order(text, uuid) to anon, authenticated;
