'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';

export default function DeliveryPortal() {
  const router = useRouter();
  const store = useStore();

  useEffect(() => {
    if (!store.ready) return;
    if (store.profile?.role !== 'sub_admin') router.replace('/delivery/login');
  }, [router, store.profile, store.ready]);

  const authorized = store.ready && store.profile?.role === 'sub_admin';
  if (!authorized) return null;

  const partner = store.profile.email;
  const assigned = store.orders.filter((order) => order.deliveryPartner === partner);
  const activeAssigned = assigned.filter((order) => order.status !== 'Delivered');
  const ready = store.orders.filter((order) => order.status === 'Ready for Pickup' && !order.deliveryPartner);

  const updateOrder = (id, changes) => {
    store.update((current) => ({
      ...current,
      orders: current.orders.map((order) => order.id === id ? { ...order, ...changes } : order),
    }));
  };

  const accept = (order) => {
    store.update((current) => ({
      ...current,
      orders: current.orders.map((entry) => entry.id === order.id
        ? { ...entry, deliveryPartner: partner, status: 'Out for Delivery' }
        : entry),
    }), {
      action: 'Order accepted',
      details: { orderId: order.id, partner },
    });
  };

  const mapsUrl = (order) => {
    const destination = order.customer.location
      ? `${order.customer.location.lat},${order.customer.location.lng}`
      : order.customer.address;
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(store.settings.pickupAddress)}&destination=${encodeURIComponent(destination)}&travelmode=driving`;
  };

  const OrderCard = ({ order, canAccept }) => (
    <article className="rounded-2xl bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold text-orange-600">{order.id}</p><h2 className="text-xl font-black">{order.customer.name}</h2></div><span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-700">{order.status}</span></div>
      <p className="mt-3 text-sm text-slate-600">{order.customer.address}</p>
      {order.status === 'Delivered'
        ? <p className="mt-2 text-sm text-slate-500">{order.customer.phone}</p>
        : <a href={`tel:${order.customer.phone}`} className="mt-2 block font-bold text-green-700">Call {order.customer.phone}</a>}
      <div className="mt-4 rounded-xl bg-slate-50 p-3">{order.items.map((item) => <p key={item.key}>{item.name} {item.variant} × {item.quantity}</p>)}</div>
      <div className="mt-3 flex justify-between font-bold"><span>{order.paymentMode === 'COD' ? `COLLECT ₹${order.total} CASH` : 'PAID UPI'}</span><span>₹{order.total}</span></div>
      {order.customer.location && <p className="mt-3 text-xs text-slate-500">GPS: {order.customer.location.lat.toFixed(5)}, {order.customer.location.lng.toFixed(5)}</p>}
      {order.status === 'Delivered' ? (
        <p className="mt-4 rounded-xl bg-green-50 p-3 text-center text-sm font-bold text-green-800">Completed · no further actions</p>
      ) : (
        <>
          <a href={mapsUrl(order)} target="_blank" rel="noreferrer" className="mt-4 block rounded-xl bg-blue-600 p-3 text-center font-black text-white">Start Delivery (Google Maps)</a>
          {canAccept ? (
            <button onClick={() => accept(order)} className="mt-3 w-full rounded-xl bg-orange-600 p-3 font-bold text-white">Accept order</button>
          ) : (
            <div className="mt-3 flex gap-2">
              <button onClick={() => updateOrder(order.id, { status: 'Out for Delivery' })} className="flex-1 rounded-xl border border-orange-600 p-3 font-bold text-orange-600">Mark Picked Up</button>
              <button onClick={() => updateOrder(order.id, { status: 'Delivered' })} className="flex-1 rounded-xl bg-green-600 p-3 font-bold text-white">Mark Delivered</button>
            </div>
          )}
        </>
      )}
    </article>
  );

  return (
    <main className="min-h-screen bg-slate-100 p-4">
      <div className="mx-auto max-w-xl">
        {store.storageError && <div role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{store.storageError}</div>}
        <header className="mb-5 flex items-center justify-between"><div><p className="text-xs font-bold text-orange-600">Aroma Delivery</p><h1 className="text-2xl font-black">My Deliveries</h1></div><button onClick={async () => { await supabase?.auth.signOut(); router.push('/delivery/login'); }} className="text-sm font-bold">Sign out</button></header>
        <section className="mb-6 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white p-4 text-center"><p className="text-2xl font-black text-orange-600">{activeAssigned.length}</p><p className="text-xs text-slate-500">Active deliveries</p></div>
          <div className="rounded-2xl bg-white p-4 text-center"><p className="text-2xl font-black text-blue-600">{ready.length}</p><p className="text-xs text-slate-500">Ready to accept</p></div>
        </section>
        {!!ready.length && <section><h2 className="mb-3 font-black">Ready for pickup</h2><div className="space-y-4">{ready.map((order) => <OrderCard key={order.id} order={order} canAccept />)}</div></section>}
        <section className="mt-6"><h2 className="mb-3 font-black">My deliveries</h2><div className="space-y-4">{assigned.map((order) => <OrderCard key={order.id} order={order} />)}{!assigned.length && <p className="rounded-2xl bg-white p-8 text-center text-slate-500">No deliveries assigned.</p>}</div></section>
      </div>
    </main>
  );
}
