'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CATEGORIES } from '@/data/menu';
import { useStore } from '@/lib/store';

const emojiFor = (category) => ({
  'Soft Drinks': '🥤',
  Soups: '🍲',
  Biryani: '🍛',
  'Pav Bhaji And Others': '🥪',
  Starters: '🍗',
  'Rice (Basmati)': '🍚',
  Noodles: '🍜',
}[category] || '🍽️');

const VegBadge = ({ veg }) => (
  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
    <span className={`grid h-4 w-4 place-items-center border ${veg ? 'border-green-600' : 'border-red-600'}`}>
      <span className={`h-2 w-2 rounded-full ${veg ? 'bg-green-600' : 'bg-red-600'}`} />
    </span>
    {veg ? 'VEG' : 'NON-VEG'}
  </span>
);

export default function CustomerPage() {
  const store = useStore();
  const { trackOrder, ready: storeReady } = store;
  const [query, setQuery] = useState('');
  const [diet, setDiet] = useState('All');
  const [category, setCategory] = useState('All');
  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [variantProduct, setVariantProduct] = useState(null);
  const [customer, setCustomer] = useState({ name: '', phone: '', address: '' });
  const [location, setLocation] = useState(null);
  const [locationPrompt, setLocationPrompt] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locating, setLocating] = useState(false);
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [utr, setUtr] = useState('');
  const [placed, setPlaced] = useState(false);
  const [lastOrderId, setLastOrderId] = useState('');
  const [lastOrderToken, setLastOrderToken] = useState('');
  const [trackedOrder, setTrackedOrder] = useState(null);
  const [trackingError, setTrackingError] = useState('');

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        setLastOrderId(localStorage.getItem('aroma-last-order-id') || '');
        setLastOrderToken(localStorage.getItem('aroma-last-order-token') || '');
      } catch {
        setLastOrderId('');
        setLastOrderToken('');
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!storeReady || !lastOrderId || !lastOrderToken) return undefined;
    let active = true;
    const refreshTracking = async () => {
      try {
        const order = await trackOrder(lastOrderId, lastOrderToken);
        if (active) {
          setTrackedOrder(order);
          setTrackingError('');
        }
      } catch (error) {
        if (active) setTrackingError(error.message || 'Unable to refresh order tracking.');
      }
    };
    void refreshTracking();
    const timer = window.setInterval(refreshTracking, 20000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [lastOrderId, lastOrderToken, storeReady, trackOrder]);

  const products = store.products.filter((product) => {
    if (product.deleted) return false;
    const matchesSearch = product.name.toLowerCase().includes(query.toLowerCase());
    const matchesCategory = category === 'All' || product.category === category;
    const matchesDiet = diet === 'All' || (diet === 'Veg' ? product.veg : !product.veg);
    return matchesSearch && matchesCategory && matchesDiet;
  });

  const cartTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const validCartTotal = Number.isFinite(cartTotal) && cartTotal > 0;
  const upiUri = validCartTotal
    ? `upi://pay?pa=${encodeURIComponent(store.settings.upiId)}&pn=Aroma%20Biryani&am=${cartTotal}&cu=INR`
    : '';
  const qrUrl = useMemo(
    () => upiUri
      ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(upiUri)}`
      : '',
    [upiUri],
  );

  const isAvailable = (product) => {
    const variants = product.variants || [];
    return variants.length ? variants.some((variant) => variant.available) : product.available;
  };

  const addItem = (product, variant = null) => {
    setPlaced(false);
    const key = `${product.id}:${variant?.id || 'base'}`;
    setCart((current) => {
      const existing = current.find((item) => item.key === key);
      if (existing) {
        return current.map((item) => item.key === key ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...current, {
        key,
        productId: product.id,
        name: product.name,
        variant: variant?.name || '',
        price: variant?.price ?? product.price,
        quantity: 1,
      }];
    });
    setVariantProduct(null);
  };

  const handleAdd = (product) => {
    const variants = product.variants || [];
    if (variants.length) {
      const availableVariants = variants.filter((variant) => variant.available);
      if (availableVariants.length) setVariantProduct({ ...product, variants: availableVariants });
    } else if (product.available) {
      addItem(product);
    }
  };

  const updateQty = (key, delta) => {
    setPlaced(false);
    setCart((current) => current
      .map((item) => item.key === key ? { ...item, quantity: item.quantity + delta } : item)
      .filter((item) => item.quantity > 0));
  };

  const requestCurrentLocation = () => {
    setLocationPrompt(false);
    setLocationError('');
    if (!navigator.geolocation) {
      setLocationError('Current location is not supported by this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: 'Current location',
          source: 'gps',
        });
        setLocating(false);
      },
      () => {
        setLocationError('Location permission was denied. Add a landmark or address instead.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  const placeOrder = async (event) => {
    event.preventDefault();
    if (!store.ready || !cart.length || !validCartTotal || !customer.name || !customer.phone || !location) return;
    const order = {
      id: `AR${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      trackingToken: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      customer: {
        ...customer,
        address: customer.address || location.label,
        location,
      },
      items: cart,
      total: cartTotal,
      paymentMode,
      utr: paymentMode === 'UPI' ? utr : '',
      status: 'Pending',
      deliveryPartner: '',
    };
    const saved = await store.update((current) => ({ ...current, orders: [order, ...current.orders] }), {
      action: 'Order placed',
      details: { orderId: order.id, total: order.total },
    });
    if (!saved) {
      setLocationError(store.storageError || 'Unable to send the order. Please try again.');
      return;
    }
    try {
      localStorage.setItem('aroma-last-order-id', order.id);
      localStorage.setItem('aroma-last-order-token', order.trackingToken);
    } catch {
      setTrackingError(`Order was saved, but this browser could not save its tracking shortcut. Keep this order ID: ${order.id}`);
    }
    setCart([]);
    setPlaced(true);
    setLastOrderId(order.id);
    setLastOrderToken(order.trackingToken);
    setTrackedOrder(order);
    setCartOpen(false);
  };

  return (
    <main className="min-h-screen bg-[#fffdfb] pb-28">
      {store.storageError && <div role="alert" className="bg-red-50 px-4 py-2 text-center text-sm text-red-700">{store.storageError}</div>}
      <header className="restaurant-header sticky top-0 z-30 border-b border-stone-100 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex min-h-[76px] items-center justify-between gap-4">
            <Link href="/" className="flex min-w-0 items-center gap-3" aria-label="Aroma Biryani home">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#fff0e5] text-2xl">🍲</span>
              <span className="min-w-0">
                <span className="block truncate text-base font-extrabold tracking-tight text-stone-900 sm:text-lg">Aroma Biryani</span>
                <span className="block truncate text-[11px] font-medium text-stone-500 sm:text-xs">Bombay Spl Chinese Food</span>
              </span>
            </Link>
            <div className="hidden items-center gap-5 md:flex">
              <span className="text-right text-xs leading-5 text-stone-500">
                <span className="block font-semibold text-stone-800">11-23-227 Thilak Road</span>
                Warangal · Closes 11:00 PM
              </span>
              <a href="https://www.google.com/maps/search/?api=1&query=11-23-227+Thilak+Road+Warangal" target="_blank" rel="noreferrer" className="rounded-full border border-stone-200 px-4 py-2 text-xs font-bold text-stone-700 transition hover:border-orange-200 hover:text-orange-700">
                View location ↗
              </a>
            </div>
            <a href="#menu" className="rounded-full bg-[#20201f] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-orange-700 sm:px-5">Explore menu</a>
          </div>
          <div className="flex items-center gap-2 border-t border-stone-100 py-3">
            <label className="flex min-w-0 flex-1 items-center gap-3 rounded-xl bg-stone-50 px-4 py-3 ring-1 ring-stone-100 transition focus-within:bg-white focus-within:ring-orange-300">
              <span aria-hidden="true" className="text-lg text-stone-400">⌕</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search dishes on the menu" className="w-full bg-transparent text-sm outline-none placeholder:text-stone-400" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="text-lg text-stone-400 hover:text-stone-800">×</button>}
            </label>
            <div className="flex shrink-0 rounded-xl bg-stone-100 p-1">
              {['All', 'Veg', 'Non-Veg'].map((value) => (
                <button key={value} onClick={() => setDiet(value)} className={`filter-pill rounded-lg px-2.5 py-2 text-[11px] font-bold sm:px-3 ${diet === value ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}>{value}</button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 pb-8 pt-6 sm:px-6 sm:pt-9">
        <div className="menu-enter relative isolate overflow-hidden rounded-[26px] border border-[#f4e3d2] bg-[#fff5eb] px-6 py-7 sm:px-9 sm:py-9">
          <div aria-hidden="true" className="absolute -right-10 -top-20 -z-10 h-64 w-64 rounded-full border-[34px] border-white/50 sm:right-16 sm:top-[-105px] sm:h-80 sm:w-80" />
          <div className="absolute right-7 top-1/2 hidden -translate-y-1/2 sm:block" aria-hidden="true">
            <div className="grid h-36 w-36 place-items-center rounded-full bg-white/75 text-7xl shadow-[0_16px_40px_rgba(87,54,30,0.09)] sm:h-44 sm:w-44 sm:text-8xl">🍛</div>
            <span className="absolute -bottom-2 -left-7 rounded-full border border-orange-100 bg-white px-3 py-2 text-[10px] font-bold text-stone-700 shadow-sm">Made fresh, served hot</span>
          </div>
          <div className="max-w-[620px]">
            <p className="mb-3 text-[10px] font-extrabold uppercase tracking-[0.24em] text-orange-700">A little spice, a lot of comfort</p>
            <h2 className="max-w-lg text-3xl font-black leading-[1.08] tracking-[-0.04em] text-stone-900 sm:text-5xl">Your favourites,<br className="hidden sm:block" /> made fresh today.</h2>
            <p className="mt-4 max-w-md text-sm leading-6 text-stone-600">Biryani, Bombay-style Chinese and homestyle comfort—cooked to order in Warangal.</p>
            <div className="mt-6 flex flex-wrap items-center gap-2 text-xs font-semibold text-stone-700">
              <span className="rounded-full bg-white/80 px-3 py-2">◷ &nbsp;15–25 min</span>
              <span className="rounded-full bg-white/80 px-3 py-2">⌖ &nbsp;Warangal</span>
              <span className="rounded-full bg-white/80 px-3 py-2">Open until 11 PM</span>
            </div>
          </div>
        </div>

        {trackedOrder && (
          <section className="menu-enter mt-6 rounded-2xl border border-green-100 bg-white p-5 shadow-[0_5px_20px_rgba(28,40,26,0.04)] sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-green-700">Order tracking</p><h2 className="mt-1 text-xl font-black tracking-tight">{trackedOrder.id}</h2></div>
              <span className="rounded-full bg-green-50 px-4 py-2 text-xs font-extrabold text-green-800">{trackedOrder.status}</span>
            </div>
            <p className="mt-3 text-sm text-stone-600">Delivering to {trackedOrder.customer.address}</p>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-stone-100"><div className={`h-full rounded-full bg-green-600 transition-all duration-500 ${trackedOrder.status === 'Delivered' ? 'w-full' : trackedOrder.status === 'Out for Delivery' ? 'w-4/5' : trackedOrder.status === 'Ready for Pickup' ? 'w-3/5' : trackedOrder.status === 'Preparing' ? 'w-2/5' : 'w-1/5'}`} /></div>
            {trackedOrder.deliveryPartner
              ? <p className="mt-3 text-xs font-semibold text-green-800">Delivery partner: {trackedOrder.deliveryPartner}</p>
              : <p className="mt-3 text-xs text-stone-500">We’re finding a delivery partner for your order.</p>}
          </section>
        )}
        {trackingError && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{trackingError}</p>}

        <section id="menu" className="scroll-mt-36 pt-9 sm:pt-11">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-orange-700">Cooked when you order</p>
              <h2 className="mt-1 text-2xl font-black tracking-[-0.035em] text-stone-900 sm:text-3xl">Explore the menu</h2>
            </div>
            <p className="text-xs font-medium text-stone-500">{products.length} dishes to choose from</p>
          </div>

          <div className="scrollbar-hide -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
            {['All', ...CATEGORIES].map((value) => (
              <button key={value} onClick={() => setCategory(value)} className={`filter-pill flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-bold ${category === value ? 'border-stone-900 bg-stone-900 text-white shadow-sm' : 'border-stone-200 bg-white text-stone-600 hover:border-orange-200 hover:text-orange-700'}`}>
                {value !== 'All' && <span aria-hidden="true">{emojiFor(value)}</span>}
                {value}
              </button>
            ))}
          </div>

          <div className="mb-4 mt-5 flex items-center justify-between border-b border-stone-200 pb-3">
            <h3 className="text-sm font-extrabold text-stone-800">{category === 'All' ? 'All dishes' : category}</h3>
            <span className="text-[11px] font-medium text-stone-400">Prices in ₹</span>
          </div>

          {products.length ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
              {products.map((product, index) => {
                const available = isAvailable(product);
                const prices = (product.variants || []).filter((variant) => variant.available).map((variant) => variant.price);
                const priceText = prices.length ? `₹${Math.min(...prices)} – ₹${Math.max(...prices)}` : `₹${product.price}`;
                const artClass = ({
                  'Soft Drinks': 'food-art--drinks',
                  Soups: 'food-art--soups',
                  Biryani: 'food-art--biryani',
                  'Pav Bhaji And Others': 'food-art--pav',
                  Starters: 'food-art--starters',
                  'Rice (Basmati)': 'food-art--rice',
                  Noodles: 'food-art--noodles',
                })[product.category];
                return (
                  <article key={product.id} className={`food-card menu-enter flex min-h-[154px] items-center gap-4 rounded-2xl border border-stone-200/90 bg-white p-4 ${available ? '' : 'opacity-65'}`} style={{ animationDelay: `${Math.min(index % 10, 9) * 35}ms` }}>
                    <div className="min-w-0 flex-1 py-1">
                      <VegBadge veg={product.veg} />
                      <h4 className="mt-2 line-clamp-2 text-[15px] font-extrabold leading-5 tracking-[-0.015em] text-stone-900">{product.name}</h4>
                      {product.description && <p className="mt-1 text-xs text-stone-500">{product.description}</p>}
                      {product.customisable && <p className="mt-1 text-[10px] font-semibold text-stone-400">Customisable</p>}
                      <div className="mt-3 flex items-center gap-3">
                        <span className="text-sm font-extrabold text-stone-900">{priceText}</span>
                        <button disabled={!available} onClick={() => handleAdd(product)} className={`min-w-[66px] rounded-lg border px-3 py-1.5 text-[11px] font-extrabold tracking-wide transition active:scale-95 ${available ? 'border-orange-200 bg-white text-orange-700 hover:border-orange-500 hover:bg-orange-50' : 'cursor-not-allowed border-stone-200 bg-stone-50 text-stone-400'}`}>
                          {available ? 'ADD +' : 'SOLD OUT'}
                        </button>
                      </div>
                    </div>
                    <div className={`food-art ${artClass} grid h-[112px] w-[112px] shrink-0 place-items-center rounded-xl sm:h-[122px] sm:w-[122px]`}>
                      {product.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                      ) : <span aria-hidden="true" className="dish-emoji text-[50px] sm:text-[56px]">{emojiFor(product.category)}</span>}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-5 py-14 text-center">
              <span className="text-4xl">🍽️</span>
              <h3 className="mt-3 font-bold text-stone-800">No dishes found</h3>
              <p className="mt-1 text-sm text-stone-500">Try another search or clear the filters.</p>
              <button onClick={() => { setQuery(''); setCategory('All'); setDiet('All'); }} className="mt-4 text-sm font-bold text-orange-700">Clear filters</button>
            </div>
          )}
        </section>
      </section>

      {cartCount > 0 && (
        <button onClick={() => setCartOpen(true)} className="fixed bottom-4 left-1/2 z-40 flex min-w-[min(92vw,380px)] -translate-x-1/2 items-center justify-between gap-5 rounded-2xl bg-[#246b45] px-5 py-4 text-left font-bold text-white shadow-[0_12px_36px_rgba(27,74,47,0.28)] transition hover:bg-[#1d5b3a] active:scale-[0.98]">
          <span className="text-xs font-semibold text-white/85">{cartCount} {cartCount === 1 ? 'item' : 'items'} added</span><span className="text-sm">View cart <span className="mx-1 text-white/60">·</span> ₹{cartTotal} &nbsp;›</span>
        </button>
      )}

      {variantProduct && (
        <div className="scrim-enter fixed inset-0 z-50 grid place-items-end bg-stone-950/45 p-0 backdrop-blur-[2px] sm:place-items-center sm:p-4" onClick={() => setVariantProduct(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="portion-title" className="sheet-enter w-full rounded-t-[26px] bg-white p-6 shadow-2xl sm:max-w-md sm:rounded-3xl" onClick={(event) => event.stopPropagation()}>
            <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-stone-200 sm:hidden" />
            <h2 id="portion-title" className="text-xl font-black tracking-tight">Choose a portion</h2>
            <p className="mb-5 mt-1 text-sm text-stone-500">{variantProduct.name}</p>
            {variantProduct.variants.map((variant) => (
              <button key={variant.id} onClick={() => addItem(variantProduct, variant)} className="mb-3 flex w-full items-center justify-between rounded-xl border border-stone-200 p-4 text-left transition hover:border-orange-300 hover:bg-orange-50/50">
                <span className="font-bold text-stone-800">{variant.name}</span><span className="font-black text-orange-700">₹{variant.price}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {cartOpen && (
        <div className="scrim-enter fixed inset-0 z-50 bg-stone-950/45 backdrop-blur-[2px]" onClick={() => setCartOpen(false)}>
          <aside role="dialog" aria-modal="true" aria-labelledby="cart-title" className="drawer-enter ml-auto h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-2xl sm:p-7" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-stone-100 pb-4"><div><p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-orange-700">Almost there</p><h2 id="cart-title" className="mt-1 text-2xl font-black tracking-tight">Your cart</h2></div><button aria-label="Close cart" onClick={() => setCartOpen(false)} className="grid h-10 w-10 place-items-center rounded-full bg-stone-100 text-stone-600 transition hover:bg-stone-200">✕</button></div>
            {cart.map((item) => (
              <div key={item.key} className="mt-4 flex items-center justify-between gap-3 border-b border-stone-100 pb-4">
                <div><p className="font-bold text-stone-900">{item.name}</p>{item.variant && <p className="mt-0.5 text-xs text-stone-500">{item.variant}</p>}<p className="mt-1 text-sm font-bold text-stone-700">₹{item.price * item.quantity}</p></div>
                <div className="flex items-center gap-3 rounded-lg border border-orange-200 px-3 py-2 text-sm font-bold text-orange-700"><button aria-label={`Remove one ${item.name}`} onClick={() => updateQty(item.key, -1)}>−</button><span>{item.quantity}</span><button aria-label={`Add one ${item.name}`} onClick={() => updateQty(item.key, 1)}>+</button></div>
              </div>
            ))}
            {!cart.length && <p className="py-10 text-center text-stone-500">Your cart is empty.</p>}
            {cart.length > 0 && (
              <form onSubmit={placeOrder} className="mt-6 space-y-3">
                <p className="rounded-xl bg-[#fff6ed] p-3 text-xs leading-5 text-orange-900">Guest checkout is enabled. Your order is sent to the restaurant and stored in its order system.</p>
                <input required value={customer.name} onChange={(event) => setCustomer({ ...customer, name: event.target.value })} placeholder="Customer name" className="w-full rounded-xl border border-stone-200 p-3 text-sm outline-none transition focus:border-orange-400" />
                <input required value={customer.phone} onChange={(event) => setCustomer({ ...customer, phone: event.target.value })} placeholder="Phone number" className="w-full rounded-xl border border-stone-200 p-3 text-sm outline-none transition focus:border-orange-400" />
                <div className="rounded-xl border border-stone-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div><p className="font-bold text-stone-800">Delivery location</p><p className="mt-1 text-xs text-stone-500">{location ? `${location.label} (${location.lat.toFixed(5)}, ${location.lng.toFixed(5)})` : 'Use your current location for accurate delivery.'}</p></div>
                    <button type="button" onClick={() => setLocationPrompt(true)} disabled={locating} className="shrink-0 rounded-lg bg-stone-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-orange-700 disabled:opacity-60">{locating ? 'Finding…' : location ? 'Change' : 'Use location'}</button>
                  </div>
                  {locationError && <p role="alert" className="mt-2 text-xs text-red-600">{locationError}</p>}
                </div>
                <textarea value={customer.address} onChange={(event) => setCustomer({ ...customer, address: event.target.value })} placeholder="Landmark / house / street (optional)" className="w-full rounded-xl border border-stone-200 p-3 text-sm outline-none transition focus:border-orange-400" />
                <div className="flex gap-2">{['UPI', 'COD'].map((mode) => <button type="button" key={mode} onClick={() => setPaymentMode(mode)} className={`flex-1 rounded-xl border p-3 text-sm font-bold transition ${paymentMode === mode ? 'border-orange-300 bg-orange-50 text-orange-800' : 'border-stone-200 text-stone-600 hover:bg-stone-50'}`}>{mode}</button>)}</div>
                {paymentMode === 'UPI' && validCartTotal && (
                  <div className="rounded-2xl border border-stone-200 p-4 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrUrl} alt="Dynamic UPI QR" className="mx-auto h-52 w-52" />
                    <p className="text-xs text-stone-500">Pay exact cart total</p>
                    <p className="mt-2 font-black">{store.settings.upiId}</p>
                    <a href={upiUri} className="mt-3 block rounded-xl bg-[#246b45] p-3 text-sm font-bold text-white transition hover:bg-[#1d5b3a]">Pay via UPI App</a>
                    <input value={utr} onChange={(event) => setUtr(event.target.value)} placeholder="UTR / Transaction Reference (optional)" className="mt-3 w-full rounded-xl border border-stone-200 p-3 text-sm outline-none focus:border-orange-400" />
                  </div>
                )}
                <button disabled={!store.ready || !validCartTotal || !location} className="w-full rounded-xl bg-orange-700 p-4 font-extrabold text-white shadow-sm transition hover:bg-orange-800 disabled:cursor-not-allowed disabled:bg-stone-300">{placed ? 'Order placed!' : `Place order · ₹${cartTotal}`}</button>
              </form>
            )}

            {locationPrompt && (
              <div className="scrim-enter fixed inset-0 z-[60] grid place-items-center bg-stone-950/45 p-4 backdrop-blur-[2px]" onClick={() => setLocationPrompt(false)}>
                <div role="dialog" aria-modal="true" aria-labelledby="location-title" className="sheet-enter w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
                  <div className="text-center text-4xl">📍</div>
                  <h2 id="location-title" className="mt-3 text-center text-xl font-black tracking-tight">Use current location?</h2>
                  <p className="mt-2 text-center text-sm leading-6 text-stone-600">Current location works better than typing an address. It helps your delivery partner find you accurately.</p>
                  <button type="button" onClick={requestCurrentLocation} className="mt-5 w-full rounded-xl bg-stone-900 p-3 text-sm font-extrabold text-white transition hover:bg-orange-700">Use my current location</button>
                  <button type="button" onClick={() => setLocationPrompt(false)} className="mt-3 w-full text-sm font-bold text-stone-500 hover:text-stone-800">Not now</button>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
