'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CATEGORIES } from '@/data/menu';
import { useStore } from '@/lib/store';
import { normalizeEmail } from '@/lib/partnerAuth';
import { supabase } from '@/lib/supabase';

const tabs = ['Products', 'Sales / Orders', 'Price History', 'Activity Log', 'Sub-Admins', 'Settings'];

function SettingsForm({ settings, onSave }) {
  const [draft, setDraft] = useState(settings);

  return (
    <section className="max-w-xl rounded-2xl bg-white p-6">
      <label className="block font-bold">
        Shop UPI ID
        <input value={draft.upiId} onChange={(event) => setDraft({ ...draft, upiId: event.target.value })} className="mt-2 w-full rounded-xl border p-3" />
      </label>
      <label className="mt-4 block font-bold">
        Pickup Address
        <input value={draft.pickupAddress} onChange={(event) => setDraft({ ...draft, pickupAddress: event.target.value })} className="mt-2 w-full rounded-xl border p-3" />
      </label>
      <button onClick={() => onSave(draft)} className="mt-5 rounded-xl bg-orange-600 px-5 py-3 font-bold text-white">Save settings</button>
    </section>
  );
}

export default function AdminDashboard() {
  const router = useRouter();
  const store = useStore();
  const [tab, setTab] = useState('Products');
  const [query, setQuery] = useState('');
  const [newProduct, setNewProduct] = useState({ name: '', category: CATEGORIES[0], price: '', veg: true, customisable: false, image: '' });
  const [imageError, setImageError] = useState('');
  const [newPartner, setNewPartner] = useState({ email: '', password: '' });
  const [partnerError, setPartnerError] = useState('');
  const [partnerNotice, setPartnerNotice] = useState('');
  const [partnerBusy, setPartnerBusy] = useState(false);

  useEffect(() => {
    if (!store.ready) return;
    if (store.profile?.role !== 'main_admin') router.replace('/admin/login');
  }, [router, store.profile, store.ready]);

  const authorized = store.ready && store.profile?.role === 'main_admin';
  if (!authorized) return null;

  const products = store.products.filter((product) => !product.deleted && (
    product.name.toLowerCase().includes(query.toLowerCase()) ||
    product.category.toLowerCase().includes(query.toLowerCase())
  ));
  const deleted = store.products.filter((product) => product.deleted);
  const activeOrders = store.orders.filter((order) => order.status !== 'Delivered');

  const updateProduct = (id, changes, activity = null) => {
    store.update((current) => ({
      ...current,
      products: current.products.map((product) => product.id === id ? { ...product, ...changes } : product),
    }), activity);
  };

  const toggleProduct = (product) => {
    updateProduct(product.id, { available: !product.available }, {
      action: 'Availability changed',
      details: { item: product.name, available: !product.available },
    });
  };

  const changePrice = (product, price) => {
    const next = Number(price);
    if (!Number.isFinite(next) || next <= 0 || next === product.price) return;
    store.update((current) => ({
      ...current,
      products: current.products.map((entry) => entry.id === product.id ? { ...entry, price: next } : entry),
      priceLogs: [{ id: crypto.randomUUID(), at: new Date().toISOString(), item: product.name, old: product.price, next, actor: 'Main Admin' }, ...current.priceLogs],
    }), {
      action: 'Price changed',
      details: { item: product.name, old: product.price, next },
    });
  };

  const addVariant = (product) => {
    const name = window.prompt('Variant name (for example Half Plate)');
    const price = Number(window.prompt('Variant price'));
    if (!name || !Number.isFinite(price) || price <= 0) return;
    updateProduct(product.id, {
      variants: [...(product.variants || []), { id: crypto.randomUUID(), name, price, available: true }],
    }, {
      action: 'Variant added',
      details: { item: product.name, variant: name, price },
    });
  };

  const updateVariant = (product, variant, changes) => {
    const nextPrice = changes.price === undefined ? variant.price : Number(changes.price);
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) return;
    const priceChanged = changes.price !== undefined && nextPrice !== variant.price;
    if (changes.price !== undefined && !priceChanged) return;
    store.update((current) => ({
      ...current,
      products: current.products.map((entry) => entry.id === product.id
        ? {
          ...entry,
          variants: entry.variants.map((item) => item.id === variant.id ? { ...item, ...changes, price: nextPrice } : item),
        }
        : entry),
      priceLogs: priceChanged
        ? [{ id: crypto.randomUUID(), at: new Date().toISOString(), item: `${product.name} · ${variant.name}`, old: variant.price, next: nextPrice, actor: 'Main Admin' }, ...current.priceLogs]
        : current.priceLogs,
    }), {
      action: priceChanged ? 'Variant price changed' : 'Variant availability changed',
      details: priceChanged
        ? { item: product.name, variant: variant.name, old: variant.price, next: nextPrice }
        : { item: product.name, variant: variant.name, available: changes.available },
    });
  };

  const addProduct = (event) => {
    event.preventDefault();
    const price = Number(newProduct.price);
    if (!Number.isFinite(price) || price <= 0) return;
    const product = {
      ...newProduct,
      id: crypto.randomUUID(),
      price,
      available: true,
      variants: [],
    };
    const saved = store.update((current) => ({ ...current, products: [product, ...current.products] }), {
      action: 'Product added',
      details: { item: product.name },
    });
    if (!saved) return;
    setNewProduct({ name: '', category: CATEGORIES[0], price: '', veg: true, customisable: false, image: '' });
  };

  const readImage = (event, productId = null) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setImageError('Choose an image smaller than 5 MB.');
      event.target.value = '';
      return;
    }
    setImageError('');
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 900 / Math.max(image.width, image.height));
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext('2d');
        if (!context) {
          setImageError('Unable to prepare the selected image.');
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const imageUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (productId) {
          updateProduct(productId, { image: imageUrl }, {
            action: 'Product image changed',
            details: { item: store.products.find((entry) => entry.id === productId)?.name },
          });
        } else {
          setNewProduct((current) => ({ ...current, image: imageUrl }));
        }
      };
      image.onerror = () => setImageError('The selected file is not a valid image.');
      image.src = String(reader.result);
    };
    reader.onerror = () => setImageError('Unable to read the selected image.');
    reader.readAsDataURL(file);
  };

  const deleteProduct = (product) => {
    updateProduct(product.id, { deleted: true }, {
      action: 'Product deleted',
      details: { item: product.name },
    });
  };

  const addAdmin = async (event) => {
    event.preventDefault();
    setPartnerError('');
    setPartnerNotice('');
    setPartnerBusy(true);
    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session) throw new Error('Your admin session has expired. Sign in again.');

      const response = await fetch('/api/admin/subadmins', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: normalizeEmail(newPartner.email),
          password: newPartner.password,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to create the sub-admin account.');

      setNewPartner({ email: '', password: '' });
      setPartnerNotice(`${result.updated ? 'Password updated for' : 'Account created for'} ${result.email}. Share the login ID and password with the partner.`);
      await store.refresh();
    } catch (error) {
      setPartnerError(error.message || 'Unable to create the sub-admin account.');
    } finally {
      setPartnerBusy(false);
    }
  };

  const updateOrder = (id, changes) => {
    store.update((current) => ({
      ...current,
      orders: current.orders.map((order) => order.id === id ? { ...order, ...changes } : order),
    }), {
      action: changes.deliveryPartner !== undefined ? 'Delivery partner assigned' : 'Order status changed',
      details: { orderId: id, ...changes },
    });
  };

  const clearPartnerOrders = (admin) => {
    if (!window.confirm(`Delete active orders assigned to ${admin.email}? Delivered records will be kept.`)) return;
    store.update((current) => ({
      ...current,
      orders: current.orders.filter((order) => order.deliveryPartner !== admin.email || order.status === 'Delivered'),
    }), {
      action: 'Partner orders cleared',
      details: { partner: admin.email },
    });
  };

  return (
    <main className="min-h-screen bg-slate-100 p-4 sm:p-7">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-widest text-orange-600">Aroma Biryani</p><h1 className="text-3xl font-black">Main Admin Dashboard</h1></div>
          <button onClick={async () => { await supabase?.auth.signOut(); router.push('/admin/login'); }} className="rounded-full border px-5 py-2 font-bold">Sign out</button>
        </header>
        <nav className="scrollbar-hide mb-6 flex gap-2 overflow-x-auto">
          {tabs.map((value) => (
            <button key={value} onClick={() => setTab(value)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold ${tab === value ? 'bg-orange-600 text-white' : 'bg-white'}`}>
              {value}
            </button>
          ))}
        </nav>

        {store.storageError && <div role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{store.storageError}</div>}

        {tab === 'Products' && (
          <section className="space-y-5">
            <div className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="flex flex-wrap gap-3"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or category" className="min-w-52 flex-1 rounded-xl border p-3" />
                <form onSubmit={addProduct} className="flex flex-wrap gap-2">
                  <input required value={newProduct.name} onChange={(event) => setNewProduct({ ...newProduct, name: event.target.value })} placeholder="New product" className="rounded-xl border p-3" />
                  <select value={newProduct.category} onChange={(event) => setNewProduct({ ...newProduct, category: event.target.value })} className="rounded-xl border p-3">{CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select>
                  <input required type="number" value={newProduct.price} onChange={(event) => setNewProduct({ ...newProduct, price: event.target.value })} placeholder="Price" className="w-28 rounded-xl border p-3" />
                  <input value={newProduct.image} onChange={(event) => setNewProduct({ ...newProduct, image: event.target.value })} placeholder="Image URL" className="min-w-52 rounded-xl border p-3" />
                  <label className="cursor-pointer rounded-xl border px-4 py-3 text-sm font-bold">
                    Upload image
                    <input type="file" accept="image/*" onChange={readImage} className="hidden" />
                  </label>
                  <button className="rounded-xl bg-orange-600 px-5 font-bold text-white">Add</button>
                </form>
              </div>
              {newProduct.image && (
                <div className="mt-4 flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={newProduct.image} alt="New product preview" className="h-20 w-20 rounded-xl border object-cover" />
                  <button type="button" onClick={() => setNewProduct({ ...newProduct, image: '' })} className="text-sm text-red-600">Remove image</button>
                </div>
              )}
              {imageError && <p role="alert" className="mt-3 text-sm text-red-600">{imageError}</p>}
            </div>
            {products.map((product) => (
              <article key={product.id} className="rounded-2xl bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="text-lg font-black">{product.name}</h2><p className="text-xs text-slate-500">{product.category} · {product.veg ? 'Veg' : 'Non-Veg'}</p></div>
                  <div className="flex items-center gap-3">
                    <input type="number" defaultValue={product.price} onBlur={(event) => changePrice(product, event.target.value)} className="w-24 rounded-lg border p-2" />
                    <button onClick={() => toggleProduct(product)} className={`rounded-full px-4 py-2 text-xs font-black ${product.available ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-600'}`}>{product.available ? 'ON' : 'OFF'}</button>
                    <button onClick={() => addVariant(product)} className="rounded-lg border px-3 py-2 text-sm">+ Variant</button>
                    <button onClick={() => deleteProduct(product)} className="text-sm text-red-600">Delete</button>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3">
                    <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-orange-50">
                      {product.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                      ) : <span className="text-3xl">🍽️</span>}
                    </div>
                    <input
                      aria-label={`${product.name} image URL`}
                      defaultValue={product.image || ''}
                      placeholder="Image URL"
                      onBlur={(event) => updateProduct(product.id, { image: event.target.value }, {
                        action: 'Product image changed',
                        details: { item: product.name },
                      })}
                      className="min-w-52 flex-1 rounded-lg border p-2"
                    />
                    <label className="cursor-pointer rounded-lg border bg-white px-3 py-2 text-sm font-bold">
                      Upload image
                      <input type="file" accept="image/*" onChange={(event) => readImage(event, product.id)} className="hidden" />
                    </label>
                    {product.image && (
                      <button onClick={() => updateProduct(product.id, { image: '' }, {
                        action: 'Product image removed',
                        details: { item: product.name },
                      })} className="text-sm text-red-600">Remove image</button>
                    )}
                  </div>
                </div>
                {(product.variants || []).map((variant) => (
                  <div key={variant.id} className="mt-3 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                    <span className="flex-1 font-bold">{variant.name}</span>
                    <input type="number" defaultValue={variant.price} onBlur={(event) => updateVariant(product, variant, { price: Number(event.target.value) })} className="w-24 rounded-lg border p-2" />
                    <button onClick={() => updateVariant(product, variant, { available: !variant.available })} className={`rounded-full px-3 py-1 text-xs font-bold ${variant.available ? 'bg-green-100 text-green-700' : 'bg-slate-200'}`}>{variant.available ? 'ON' : 'OFF'}</button>
                    <button onClick={() => updateProduct(product.id, { variants: product.variants.filter((entry) => entry.id !== variant.id) })} className="text-red-600">×</button>
                  </div>
                ))}
              </article>
            ))}
            {!!deleted.length && <div className="rounded-2xl bg-white p-5"><h2 className="font-black">Deleted products</h2>{deleted.map((product) => <div key={product.id} className="mt-3 flex justify-between"><span>{product.name}</span><button onClick={() => updateProduct(product.id, { deleted: false })} className="text-orange-600">Restore</button></div>)}</div>}
          </section>
        )}

        {tab === 'Sales / Orders' && (
          <section className="overflow-x-auto rounded-2xl bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">{activeOrders.length} active order(s). Delivered orders are retained in Supabase.</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => store.refresh()} className="rounded-xl border px-4 py-2 text-sm font-bold">Refresh orders</button>
                <button onClick={async () => {
                  if (!window.confirm('Import products, orders, logs, settings and partner email addresses saved in this browser into Supabase? Existing matching records may be updated.')) return;
                  const imported = await store.importLocalData();
                  if (imported) window.alert('Browser data imported into Supabase. Partner accounts must create new Supabase passwords.');
                }} className="rounded-xl border border-blue-200 px-4 py-2 text-sm font-bold text-blue-700">Import this browser’s data</button>
              </div>
            </div>
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-3">Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Payment</th><th>Status</th><th>Partner</th>
                </tr>
              </thead>
              <tbody>
                {store.orders.map((order) => {
                  const delivered = order.status === 'Delivered';
                  return (
                    <tr key={order.id} className={`border-b ${delivered ? 'bg-slate-50 text-slate-500' : ''}`}>
                      <td className="p-3">{order.id}<br /><span className="text-xs text-slate-500">{new Date(order.createdAt).toLocaleString()}</span></td>
                      <td>
                        {order.customer.name}<br />
                        {delivered ? order.customer.phone : <a href={`tel:${order.customer.phone}`}>{order.customer.phone}</a>}<br />
                        <span className="text-xs">{order.customer.address}</span>
                        {order.customer.location && !delivered && <a href={`https://www.google.com/maps/search/?api=1&query=${order.customer.location.lat},${order.customer.location.lng}`} target="_blank" rel="noreferrer" className="mt-1 block text-xs font-bold text-blue-600">Open customer location</a>}
                      </td>
                      <td>{order.items.map((item) => <div key={item.key}>{item.name} {item.variant} × {item.quantity}</div>)}</td>
                      <td>₹{order.total}</td>
                      <td>{order.paymentMode}{order.utr && <div className="text-xs">{order.utr}</div>}</td>
                      <td>
                        {delivered ? (
                          <span className="inline-flex rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">Delivered · complete</span>
                        ) : (
                          <label className="block min-w-44">
                            <span className="sr-only">Order status</span>
                            <select aria-label="Order status" value={order.status} onChange={(event) => updateOrder(order.id, { status: event.target.value })} className="w-full rounded-xl border border-slate-200 bg-orange-50 px-3 py-2.5 text-sm font-bold text-slate-800 shadow-sm outline-none transition hover:border-orange-300 focus:border-orange-500 focus:ring-4 focus:ring-orange-100">
                              {['Pending', 'Preparing', 'Ready for Pickup', 'Out for Delivery', 'Delivered'].map((value) => <option key={value}>{value}</option>)}
                            </select>
                          </label>
                        )}
                      </td>
                      <td>
                        {delivered ? (
                          <span className="text-sm">{order.deliveryPartner || 'Unassigned'}</span>
                        ) : (
                          <label className="block min-w-56">
                            <span className="sr-only">Assign delivery partner</span>
                            <select aria-label="Assign delivery partner" value={order.deliveryPartner} onChange={(event) => updateOrder(order.id, { deliveryPartner: event.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 shadow-sm outline-none transition hover:border-orange-300 focus:border-orange-500 focus:ring-4 focus:ring-orange-100">
                              <option value="">Unassigned</option>
                              {store.admins.map((admin) => <option key={admin.id} value={admin.email}>{admin.email}</option>)}
                            </select>
                          </label>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!store.orders.length && <p className="p-8 text-center text-slate-500">No orders yet.</p>}
          </section>
        )}

        {tab === 'Price History' && <section className="rounded-2xl bg-white p-5">{store.priceLogs.map((log) => <div key={log.id} className="border-b p-3">{log.item}: ₹{log.old} → ₹{log.next} · {log.actor} · {new Date(log.at).toLocaleString()}</div>)}{!store.priceLogs.length && <p className="p-8 text-center text-slate-500">No price changes.</p>}</section>}
        {tab === 'Activity Log' && <section className="rounded-2xl bg-white p-5">{store.activityLogs.map((log) => <div key={log.id} className="border-b p-3"><strong>{log.action}</strong> · {JSON.stringify(log.details)} · {new Date(log.at).toLocaleString()}</div>)}{!store.activityLogs.length && <p className="p-8 text-center text-slate-500">No activity yet.</p>}</section>}
        {tab === 'Sub-Admins' && (
          <section className="rounded-2xl bg-white p-5">
            <div className="mb-6 rounded-2xl bg-slate-50 p-5">
              <h2 className="text-lg font-black">Create delivery partner account</h2>
              <p className="mt-1 text-sm text-slate-500">Set the email login ID and password. No email confirmation is required; account creation uses the server-only Supabase service key.</p>
              <form onSubmit={addAdmin} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <label className="text-sm font-bold">Login ID (email)
                  <input required type="email" autoComplete="email" value={newPartner.email} onChange={(event) => setNewPartner({ ...newPartner, email: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 font-normal outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100" placeholder="partner@example.com" />
                </label>
                <label className="text-sm font-bold">Password
                  <input required minLength={8} type="password" autoComplete="new-password" value={newPartner.password} onChange={(event) => setNewPartner({ ...newPartner, password: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 font-normal outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100" placeholder="At least 8 characters" />
                </label>
                <button disabled={partnerBusy || !store.isConfigured} className="self-end rounded-xl bg-orange-600 px-5 py-3 font-bold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60">{partnerBusy ? 'Creating…' : 'Create account'}</button>
              </form>
              {partnerError && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{partnerError}</p>}
              {partnerNotice && <p role="status" className="mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-700">{partnerNotice}</p>}
            </div>
            {store.admins.map((admin) => {
              const orderCount = activeOrders.filter((order) => order.deliveryPartner === admin.email).length;
              return (
                <div key={admin.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
                  <div><p className="font-bold">{admin.email}</p><p className="text-xs text-slate-500">{orderCount} assigned order(s)</p></div>
                  <div className="flex flex-wrap gap-3">
                    <button onClick={() => clearPartnerOrders(admin)} className="text-sm font-bold text-orange-600">Clear assigned orders</button>
                    <button onClick={() => {
                      if (!window.confirm(`Delete delivery partner ${admin.email}?`)) return;
                      store.update((current) => ({
                        ...current,
                        admins: current.admins.filter((entry) => entry.id !== admin.id),
                        orders: current.orders.map((order) => (
                          order.deliveryPartner === admin.email && order.status !== 'Delivered'
                            ? { ...order, deliveryPartner: '' }
                            : order
                        )),
                      }), {
                        action: 'Delivery partner deleted',
                        details: { email: admin.email },
                      });
                    }} className="text-sm font-bold text-red-600">Delete account</button>
                  </div>
                </div>
              );
            })}
          </section>
        )}
        {tab === 'Settings' && (
          <SettingsForm
            key={`${store.settings.upiId}|${store.settings.pickupAddress}`}
            settings={store.settings}
            onSave={(draft) => store.update((current) => ({
              ...current,
              settings: { ...current.settings, ...draft },
            }), {
              action: 'Settings changed',
              details: draft,
            })}
          />
        )}
      </div>
    </main>
  );
}
