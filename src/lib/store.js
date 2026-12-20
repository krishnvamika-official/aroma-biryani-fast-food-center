'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PRODUCTS } from '@/data/menu';
import { supabase } from '@/lib/supabase';

const STORAGE_KEY = 'aroma-food-center-v1';
const TRACKING_TOKEN_KEY = 'aroma-last-order-token';
const initialState = {
  products: DEFAULT_PRODUCTS,
  orders: [],
  priceLogs: [],
  activityLogs: [],
  admins: [],
  settings: {
    upiId: 'aroma@upi',
    pickupAddress: '11-23-227 Thilak Road, Warangal',
  },
};

const normalizeState = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!Array.isArray(value.products) || !Array.isArray(value.orders)) return null;
  if (!Array.isArray(value.priceLogs) || !Array.isArray(value.activityLogs)) return null;
  if (!Array.isArray(value.admins) || !value.settings || typeof value.settings !== 'object') return null;
  if (!value.products.every((product) => product && typeof product.id === 'string' && typeof product.name === 'string' && Array.isArray(product.variants))) return null;
  if (!value.orders.every((order) => order && typeof order.id === 'string' && order.customer && Array.isArray(order.items))) return null;
  if (!value.admins.every((admin) => admin && typeof admin.email === 'string')) return null;

  return {
    products: value.products,
    orders: value.orders,
    priceLogs: value.priceLogs,
    activityLogs: value.activityLogs,
    admins: value.admins.map((admin) => ({
      id: admin.id,
      email: admin.email.trim().toLowerCase(),
      role: admin.role || 'sub_admin',
      createdAt: admin.createdAt || new Date().toISOString(),
    })),
    settings: {
      ...initialState.settings,
      ...value.settings,
    },
  };
};

const toProductRow = (product) => ({
  id: product.id,
  name: product.name,
  category: product.category,
  price: product.price,
  available: product.available,
  veg: product.veg,
  customisable: product.customisable,
  description: product.description || '',
  variants: product.variants || [],
  image: product.image || '',
  deleted: Boolean(product.deleted),
});

const fromProductRow = (row) => ({
  id: row.id,
  name: row.name,
  category: row.category,
  price: Number(row.price),
  available: row.available,
  veg: row.veg,
  customisable: row.customisable,
  description: row.description,
  variants: row.variants || [],
  image: row.image,
  deleted: row.deleted,
});

const toOrderRow = (order) => ({
  id: order.id,
  tracking_token: order.trackingToken || crypto.randomUUID(),
  created_at: order.createdAt,
  customer: order.customer,
  items: order.items,
  total: order.total,
  payment_mode: order.paymentMode,
  utr: order.utr || '',
  status: order.status,
  delivery_partner: order.deliveryPartner || '',
});

const fromOrderRow = (row) => ({
  id: row.id,
  trackingToken: row.tracking_token,
  createdAt: row.created_at,
  customer: row.customer,
  items: row.items,
  total: Number(row.total),
  paymentMode: row.payment_mode,
  utr: row.utr,
  status: row.status,
  deliveryPartner: row.delivery_partner,
});

const fromPriceLogRow = (row) => ({
  id: row.id,
  at: row.at,
  item: row.item,
  old: Number(row.old),
  next: Number(row.next),
  actor: row.actor,
});

const fromActivityLogRow = (row) => ({
  id: row.id,
  at: row.at,
  action: row.action,
  details: row.details,
  actor: row.actor,
});

const failIfError = ({ error }) => {
  if (error) throw error;
};

async function loadStore() {
  if (!supabase) throw new Error('Supabase is not configured. Set the public Supabase URL and publishable key.');

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const user = sessionData.session?.user || null;

  let profile = null;
  if (user) {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, role, created_at')
      .eq('id', user.id)
      .single();
    if (error) throw error;
    profile = {
      id: data.id,
      email: data.email,
      role: data.role,
      createdAt: data.created_at,
    };
  }

  const [productsResult, settingsResult] = await Promise.all([
    supabase.from('products').select('*').order('name'),
    supabase.from('settings').select('*').eq('id', true).single(),
  ]);
  failIfError(productsResult);
  failIfError(settingsResult);

  let productRows = productsResult.data || [];
  if (profile?.role === 'main_admin' && productRows.length === 0) {
    const seeded = await supabase.from('products').upsert(DEFAULT_PRODUCTS.map(toProductRow));
    failIfError(seeded);
    productRows = DEFAULT_PRODUCTS.map(toProductRow);
  }

  let orders = [];
  let priceLogs = [];
  let activityLogs = [];
  let admins = [];

  if (profile?.role === 'main_admin') {
    const [ordersResult, pricesResult, activityResult, profilesResult, invitesResult] = await Promise.all([
      supabase.from('orders').select('*').order('created_at', { ascending: false }),
      supabase.from('price_logs').select('*').order('at', { ascending: false }),
      supabase.from('activity_logs').select('*').order('at', { ascending: false }),
      supabase.from('profiles').select('id, email, role, created_at').eq('role', 'sub_admin'),
      supabase.from('staff_invites').select('email, role, created_at').eq('role', 'sub_admin'),
    ]);
    [ordersResult, pricesResult, activityResult, profilesResult, invitesResult].forEach(failIfError);
    orders = (ordersResult.data || []).map(fromOrderRow);
    priceLogs = (pricesResult.data || []).map(fromPriceLogRow);
    activityLogs = (activityResult.data || []).map(fromActivityLogRow);
    admins = [
      ...(profilesResult.data || []).map((row) => ({
        id: row.id,
        email: row.email,
        role: row.role,
        createdAt: row.created_at,
      })),
      ...(invitesResult.data || []).map((row) => ({
        id: `invite:${row.email}`,
        email: row.email,
        role: row.role,
        createdAt: row.created_at,
      })),
    ];
  } else if (profile?.role === 'sub_admin') {
    const [assignedResult, readyResult] = await Promise.all([
      supabase.from('orders').select('*').ilike('delivery_partner', profile.email).order('created_at', { ascending: false }),
      supabase.from('orders').select('*').eq('status', 'Ready for Pickup').eq('delivery_partner', '').order('created_at', { ascending: false }),
    ]);
    failIfError(assignedResult);
    failIfError(readyResult);
    const uniqueOrders = new Map(
      [...(assignedResult.data || []), ...(readyResult.data || [])].map((row) => [row.id, row]),
    );
    orders = [...uniqueOrders.values()].map(fromOrderRow);
  }

  const settings = settingsResult.data;
  return {
    state: normalizeState({
      ...initialState,
      products: productRows.length ? productRows.map(fromProductRow) : DEFAULT_PRODUCTS,
      orders,
      priceLogs,
      activityLogs,
      admins,
      settings: {
        upiId: settings.upi_id,
        pickupAddress: settings.pickup_address,
      },
    }),
    profile,
  };
}

async function persistChanges(previous, next, profile, importMode = false) {
  const previousProducts = new Map(previous.products.map((item) => [item.id, item]));
  const changedProducts = next.products
    .filter((item) => JSON.stringify(previousProducts.get(item.id)) !== JSON.stringify(item))
    .map(toProductRow);
  if (changedProducts.length) {
    failIfError(await supabase.from('products').upsert(changedProducts, { onConflict: 'id' }));
  }
  const nextProductIds = new Set(next.products.map((item) => item.id));
  const removedProductIds = previous.products.filter((item) => !nextProductIds.has(item.id)).map((item) => item.id);
  if (removedProductIds.length) {
    failIfError(await supabase.from('products').delete().in('id', removedProductIds));
  }

  if (!importMode) {
    const previousOrders = new Map(previous.orders.map((item) => [item.id, item]));
    for (const order of next.orders) {
      const before = previousOrders.get(order.id);
      if (!before) {
        failIfError(await supabase.from('orders').insert(toOrderRow(order)));
        continue;
      }

      const row = toOrderRow(order);
      const oldRow = toOrderRow(before);
      const changes = Object.fromEntries(
        Object.entries(row).filter(([key, value]) => key !== 'id' && JSON.stringify(oldRow[key]) !== JSON.stringify(value)),
      );
      if (Object.keys(changes).length) {
        failIfError(await supabase.from('orders').update(changes).eq('id', order.id));
      }
    }
    const nextOrderIds = new Set(next.orders.map((item) => item.id));
    const removedOrderIds = previous.orders.filter((item) => !nextOrderIds.has(item.id)).map((item) => item.id);
    if (removedOrderIds.length) {
      failIfError(await supabase.from('orders').delete().in('id', removedOrderIds));
    }
  }

  const previousAdmins = new Map(previous.admins.map((admin) => [admin.email, admin]));
  const nextAdmins = new Map(next.admins.map((admin) => [admin.email, admin]));
  const addedAdmins = [...nextAdmins.values()].filter((admin) => !previousAdmins.has(admin.email));
  if (addedAdmins.length) {
    const invites = addedAdmins.map((admin) => ({ email: admin.email, role: 'sub_admin' }));
    failIfError(await supabase.from('staff_invites').upsert(invites, { onConflict: 'email' }));
  }
  const removedAdmins = [...previousAdmins.values()].filter((admin) => !nextAdmins.has(admin.email));
  for (const admin of removedAdmins) {
    failIfError(await supabase.from('staff_invites').delete().eq('email', admin.email));
    if (!String(admin.id).startsWith('invite:')) {
      failIfError(await supabase.from('profiles').delete().eq('id', admin.id));
    }
  }

  if (JSON.stringify(previous.settings) !== JSON.stringify(next.settings)) {
    failIfError(await supabase.from('settings').upsert({
      id: true,
      upi_id: next.settings.upiId,
      pickup_address: next.settings.pickupAddress,
    }, { onConflict: 'id' }));
  }

  const previousPriceIds = new Set(previous.priceLogs.map((entry) => entry.id));
  const newPrices = next.priceLogs.filter((entry) => !previousPriceIds.has(entry.id));
  if (newPrices.length) {
    const rows = newPrices.map((entry) => ({
      id: entry.id,
      at: entry.at,
      item: entry.item,
      old: entry.old,
      next: entry.next,
      actor: entry.actor || profile?.email || '',
    }));
    failIfError(await (importMode
      ? supabase.from('price_logs').upsert(rows, { onConflict: 'id' })
      : supabase.from('price_logs').insert(rows)));
  }

  const previousActivityIds = new Set(previous.activityLogs.map((entry) => entry.id));
  const newActivity = next.activityLogs.filter((entry) => !previousActivityIds.has(entry.id));
  if (newActivity.length && profile) {
    const rows = newActivity.map((entry) => ({
      id: entry.id,
      at: entry.at,
      action: entry.action,
      details: entry.details || {},
      actor: entry.actor || profile.email,
    }));
    failIfError(await (importMode
      ? supabase.from('activity_logs').upsert(rows, { onConflict: 'id' })
      : supabase.from('activity_logs').insert(rows)));
  }

  if (importMode) {
    const importedOrders = next.orders.map(toOrderRow);
    if (importedOrders.length) {
      failIfError(await supabase.from('orders').upsert(importedOrders, { onConflict: 'id' }));
    }
  }
}

export function useStore() {
  const [state, setState] = useState(initialState);
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const stateRef = useRef(initialState);
  const profileRef = useRef(null);
  const readyRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const loaded = await loadStore();
      stateRef.current = loaded.state;
      profileRef.current = loaded.profile;
      setState(loaded.state);
      setProfile(loaded.profile);
      setStorageError('');
      readyRef.current = true;
      setReady(true);
      return true;
    } catch (error) {
      setStorageError(error.message || 'Unable to load data from Supabase.');
      readyRef.current = true;
      setReady(true);
      return false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!active) return;
      await refresh();
    };
    void load();

    if (!supabase) return () => { active = false; };
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      readyRef.current = false;
      setReady(false);
      setProfile(null);
      profileRef.current = null;
      window.setTimeout(load, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [refresh]);

  const update = async (updater, activity = null) => {
    if (!readyRef.current) {
      setStorageError('App data is still loading. Please try again.');
      return false;
    }
    if (!supabase) {
      setStorageError('Supabase is not configured. The change was not saved.');
      return false;
    }

    const current = stateRef.current;
    const updated = typeof updater === 'function' ? updater(current) : updater;
    const next = normalizeState(updated);
    if (!next) {
      setStorageError('The update was rejected because the app data is invalid.');
      return false;
    }

    if (activity) {
      next.activityLogs = [
        {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          action: activity.action,
          details: activity.details,
          actor: profileRef.current?.email || '',
        },
        ...next.activityLogs,
      ];
    }

    try {
      await persistChanges(current, next, profileRef.current);
      stateRef.current = next;
      setState(next);
      setStorageError('');
      return true;
    } catch (error) {
      setStorageError(error.message || 'Unable to save the change to Supabase.');
      return false;
    }
  };

  const log = (action, details) => update((current) => current, { action, details });

  const trackOrder = useCallback(async (id, trackingToken) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data, error } = await supabase.rpc('track_order', {
      p_order_id: id,
      p_tracking_token: trackingToken,
    });
    if (error) throw error;
    return data ? {
      ...data,
      trackingToken,
    } : null;
  }, []);

  const importLocalData = async () => {
    if (profileRef.current?.role !== 'main_admin') {
      setStorageError('Only the main admin can import browser data.');
      return false;
    }

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        setStorageError('No saved browser data was found for this site.');
        return false;
      }

      const parsed = normalizeState(JSON.parse(saved));
      if (!parsed) {
        setStorageError('The saved browser data is invalid and could not be imported.');
        return false;
      }

      const previous = {
        ...initialState,
        products: [],
        orders: [],
        priceLogs: [],
        activityLogs: [],
        admins: [],
      };
      const imported = {
        ...parsed,
        orders: parsed.orders.map((order) => ({
          ...order,
          trackingToken: order.trackingToken || crypto.randomUUID(),
        })),
        admins: parsed.admins.map((admin) => ({
          ...admin,
          id: `invite:${admin.email}`,
        })),
      };

      await persistChanges(previous, imported, profileRef.current, true);
      const lastOrderId = localStorage.getItem('aroma-last-order-id');
      const lastOrder = imported.orders.find((order) => order.id === lastOrderId);
      if (lastOrder) localStorage.setItem(TRACKING_TOKEN_KEY, lastOrder.trackingToken);
      stateRef.current = imported;
      setState(imported);
      setStorageError('');
      return true;
    } catch (error) {
      setStorageError(error.message || 'Unable to import the saved browser data.');
      return false;
    }
  };

  const reset = () => {
    if (!window.confirm('Reset products, orders, logs, partners and settings? This cannot be undone.')) return;
    void update(() => initialState);
  };

  return {
    ...state,
    profile,
    ready,
    storageError,
    isConfigured: Boolean(supabase),
    update,
    log,
    refresh,
    reset,
    trackOrder,
    importLocalData,
  };
}
