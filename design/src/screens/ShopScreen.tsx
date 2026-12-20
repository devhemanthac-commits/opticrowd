import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, ShoppingBag, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PICKUP_SLOTS, PRODUCTS, SCHEDULE_ITEMS } from '../data/mockData';
import { AppBar } from '../components/ui/AppBar';
import {
  CartBar,
  PickupSlotCard,
  ProductCard,
  QuantityStepper,
} from '../components/ui/Cards';
import {
  Banner,
  Button,
  EmptyState,
  FilterChips,
  SearchBar,
  SegmentedControl,
  StatusBadge,
} from '../components/ui/Primitives';
import { formatCurrency, tr } from '../utils/i18n';

/* ── Main Shop Tab ────────────────────────────────────────────────── */
export const ShopScreen: React.FC = () => {
  const { addToCart, pushOverlay, cartCount, cartSubtotal, settings } = useApp();
  const locale = settings.locale;

  const [kind, setKind] = useState<'snacks' | 'merch'>('snacks');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('All');

  const categories = useMemo(() => {
    const base = PRODUCTS.filter((p) => p.kind === kind).map((p) => p.category);
    return ['All', ...Array.from(new Set(base))];
  }, [kind]);

  const filtered = useMemo(() => {
    return PRODUCTS.filter((p) => {
      if (p.kind !== kind) return false;
      if (category !== 'All' && p.category !== category) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.stall.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [kind, category, query]);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Shop" />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6 pb-8 oc-animate-in">
        <div className="oc-container space-y-4">
        <SegmentedControl
          value={kind}
          onChange={(next) => {
            setKind(next);
            setCategory('All');
          }}
          options={[
            { id: 'snacks', label: tr(locale, 'snacksDrinks') },
            { id: 'merch', label: tr(locale, 'merchandise') },
          ]}
        />

        {kind === 'merch' && (
          <Banner
            tone="info"
            compact
            message="Merchandise orders are clearly labelled prototype flows — pickup at Arctic Goods Tent."
          />
        )}

        <SearchBar
          value={query}
          onChange={setQuery}
          placeholder={`Search ${kind === 'snacks' ? 'snacks, drinks, or stalls' : 'apparel or accessories'}`}
        />

        <FilterChips
          options={categories.map((c) => ({ id: c, label: c }))}
          selected={category}
          onSelect={setCategory}
        />

        {filtered.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="w-6 h-6" />}
            title="No items found"
            description="Adjust your search or category filter to browse available items."
            actionLabel="Clear filters"
            onAction={() => {
              setQuery('');
              setCategory('All');
            }}
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {filtered.map((product, idx) => (
              <ProductCard
                key={product.id}
                product={product}
                locale={locale}
                featured={idx === 0 && filtered.length >= 2}
                onOpen={() => pushOverlay({ type: 'product-detail', productId: product.id })}
                onQuickAdd={() => {
                  const firstInStock = product.variants.find((v) => v.inStock) ?? product.variants[0];
                  addToCart(product.id, firstInStock.id, 1);
                }}
              />
            ))}
          </div>
        )}
        </div>
      </main>

      <CartBar
        count={cartCount}
        total={cartSubtotal}
        locale={locale}
        ctaLabel={tr(locale, 'viewCart')}
        onClick={() => pushOverlay({ type: 'cart' })}
      />
    </div>
  );
};

/* ── Product Detail Overlay ───────────────────────────────────────── */
export const ProductDetailScreen: React.FC<{ productId: string }> = ({ productId }) => {
  const { popOverlay, addToCart, settings } = useApp();
  const locale = settings.locale;
  const product = PRODUCTS.find((p) => p.id === productId) ?? PRODUCTS[0];
  const defaultVariant = product.variants.find((v) => v.inStock) ?? product.variants[0];
  const [variantId, setVariantId] = useState(defaultVariant.id);
  const [qty, setQty] = useState(1);

  const selectedVariant =
    product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  const unitPrice = product.price + selectedVariant.priceDelta;
  const unavailable = product.stock === 'sold-out' || !selectedVariant.inStock;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title={product.name} onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll pb-8">
        <div className="oc-container-narrow">
        <img src={product.image} alt={product.name} className="w-full h-56 sm:h-72 md:rounded-b-[20px] object-cover" />
        <div className="px-[var(--gutter)] py-4 md:py-6 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <StatusBadge label={product.stall} tone="info" />
              <StatusBadge
                label={
                  product.stock === 'sold-out'
                    ? 'Sold out'
                    : product.stock === 'low-stock'
                      ? 'Low stock'
                      : 'In stock'
                }
                tone={
                  product.stock === 'sold-out'
                    ? 'error'
                    : product.stock === 'low-stock'
                      ? 'caution'
                      : 'success'
                }
              />
            </div>
            <h2 className="text-[22px] font-extrabold leading-tight pt-1">{product.name}</h2>
            <p className="text-[20px] font-extrabold" style={{ color: 'var(--primary-ink)' }}>
              {formatCurrency(unitPrice, locale)}
            </p>
          </div>

          <p className="text-[14px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {product.description}
          </p>

          {/* Variants / size */}
          <section className="space-y-2">
            <h3 className="text-[14px] font-bold">
              {product.kind === 'merch' ? 'Select size / option' : 'Customize option'}
            </h3>
            <div className="space-y-2">
              {product.variants.map((v) => {
                const active = v.id === variantId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={!v.inStock}
                    onClick={() => setVariantId(v.id)}
                    className="w-full min-h-[48px] ps-3 flex items-center justify-between text-[14px] cursor-pointer disabled:opacity-45"
                    style={{
                      borderBottom: '1px solid var(--border)',
                      borderInlineStart: active ? '3px solid var(--primary)' : '3px solid transparent',
                    }}
                  >
                    <span className="font-semibold">
                      {v.label} {!v.inStock ? '(Out of stock)' : ''}
                    </span>
                    <span className="font-bold">
                      {v.priceDelta > 0 ? `+${formatCurrency(v.priceDelta, locale)}` : 'Included'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Ingredients & allergen guidance for food */}
          {product.kind === 'snacks' && (product.ingredients || product.allergens) && (
            <section
              className="py-4 space-y-2"
              style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
            >
              <h3 className="text-[14px] font-bold flex items-center gap-1.5">
                <Info className="w-4 h-4" style={{ color: 'var(--primary-ink)' }} />
                Ingredients &amp; allergen guidance
              </h3>
              {product.ingredients && (
                <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                  {product.ingredients}
                </p>
              )}
              {product.allergens && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {product.allergens.map((a) => (
                    <StatusBadge key={a} label={a} tone="caution" />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Quantity + Add to Cart */}
          <div className="flex items-center justify-between pt-1">
            <span className="text-[14px] font-bold">Quantity</span>
            <QuantityStepper value={qty} min={1} max={10} onChange={setQty} />
          </div>

          <Button
            fullWidth
            disabled={unavailable}
            onClick={() => {
              addToCart(product.id, selectedVariant.id, qty);
              popOverlay();
            }}
          >
            {unavailable
              ? 'Currently Unavailable'
              : `${tr(locale, 'addToCart')} · ${formatCurrency(unitPrice * qty, locale)}`}
          </Button>
        </div>
        </div>
      </main>
    </div>
  );
};

/* ── Cart / Basket Screen ─────────────────────────────────────────── */
export const CartScreen: React.FC = () => {
  const {
    cart,
    cartSubtotal,
    updateCartQty,
    removeFromCart,
    popOverlay,
    pushOverlay,
    settings,
  } = useApp();
  const locale = settings.locale;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Your Basket" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-4">
        {cart.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="w-6 h-6" />}
            title="Your basket is empty"
            description="Add warm drinks, snacks, or winter festival merch to reserve a pickup slot."
            actionLabel="Browse Shop"
            onAction={popOverlay}
          />
        ) : (
          <>
            <div className="space-y-3">
              {cart.map((entry) => {
                const prod = PRODUCTS.find((p) => p.id === entry.productId);
                const variant = prod?.variants.find((v) => v.id === entry.variantId);
                if (!prod || !variant) return null;
                const unitPrice = prod.price + variant.priceDelta;
                return (
                  <div
                    key={`${entry.productId}-${entry.variantId}`}
                    className="py-4 flex gap-3.5"
                    style={{ borderBottom: '1px solid var(--border)' }}
                  >
                    <img
                      src={prod.image}
                      alt={prod.name}
                      className="w-16 h-16 rounded-[12px] object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[14px] font-bold truncate">{prod.name}</p>
                          <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                            {variant.label} · {prod.stall}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(entry.productId, entry.variantId)}
                          aria-label={`Remove ${prod.name}`}
                          className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                          style={{ color: 'var(--error-ink)' }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <QuantityStepper
                          value={entry.quantity}
                          min={1}
                          max={10}
                          onChange={(next) =>
                            updateCartQty(entry.productId, entry.variantId, next - entry.quantity)
                          }
                        />
                        <span className="text-[15px] font-extrabold">
                          {formatCurrency(unitPrice * entry.quantity, locale)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="py-3 space-y-2 text-[14px]">
              <div className="flex justify-between" style={{ color: 'var(--text-secondary)' }}>
                <span>Subtotal</span>
                <span>{formatCurrency(cartSubtotal, locale)}</span>
              </div>
              <div
                className="flex justify-between pt-2 text-[16px] font-extrabold"
                style={{ borderTop: '1px solid var(--border)' }}
              >
                <span>Total</span>
                <span>{formatCurrency(cartSubtotal, locale)}</span>
              </div>
            </div>

            <Button fullWidth onClick={() => pushOverlay({ type: 'pickup-slot' })}>
              Choose Pickup Slot
            </Button>
          </>
        )}
        </div>
      </main>
    </div>
  );
};

/* ── Pickup Slot Picker (with saved-show conflict warnings!) ──────── */
export const PickupSlotScreen: React.FC = () => {
  const {
    selectedSlotId,
    setSelectedSlotId,
    savedScheduleIds,
    popOverlay,
    pushOverlay,
  } = useApp();

  const conflictForSlot = (slotScheduleId?: string) => {
    if (!slotScheduleId || !savedScheduleIds.includes(slotScheduleId)) return undefined;
    return SCHEDULE_ITEMS.find((s) => s.id === slotScheduleId)?.title;
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Pickup Slot" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-4">
        <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Pick a window to skip the main queue. We flag slots that overlap with your saved shows.
        </p>

        <div className="space-y-2.5">
          {PICKUP_SLOTS.map((slot) => {
            const conflict = conflictForSlot(slot.conflictsWithScheduleId);
            const recommended = slot.id === 'slot-2040' && !conflict;
            return (
              <PickupSlotCard
                key={slot.id}
                slot={slot}
                selected={selectedSlotId === slot.id}
                conflictTitle={conflict}
                recommended={recommended}
                onSelect={() => setSelectedSlotId(slot.id)}
              />
            );
          })}
        </div>

        <Button fullWidth onClick={() => pushOverlay({ type: 'checkout' })}>
          Continue to Review &amp; Checkout
        </Button>
        </div>
      </main>
    </div>
  );
};

/* ── Checkout Screen (Bottom nav hidden automatically!) ───────────── */
export const CheckoutScreen: React.FC = () => {
  const {
    cart,
    cartSubtotal,
    selectedSlotId,
    placeShopOrder,
    isOfflineSimulated,
    connectionHealth,
    popOverlay,
    clearOverlays,
    setActiveTab,
    setWalletSubTab,
    pushOverlay,
    settings,
  } = useApp();
  const locale = settings.locale;
  const [submitting, setSubmitting] = useState(false);
  const offline = isOfflineSimulated || connectionHealth === 'offline';
  const slot = PICKUP_SLOTS.find((s) => s.id === selectedSlotId) ?? PICKUP_SLOTS[1];

  const handleConfirm = () => {
    if (submitting || offline) return;
    setSubmitting(true);
    window.setTimeout(() => {
      const order = placeShopOrder();
      setSubmitting(false);
      if (order) {
        clearOverlays();
        setWalletSubTab('orders');
        setActiveTab('wallet');
        pushOverlay({ type: 'pickup-pass', orderId: order.id });
      }
    }, 650);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Checkout" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-4">
        <Banner
          tone="caution"
          compact
          title="Demo payment · No charge"
          message="This reservation generates a one-time demo Pickup Pass inside Wallet. Vendor verification happens on a separate vendor portal."
        />

        {offline && (
          <Banner
            tone="error"
            compact
            title="Offline — checkout paused"
            message="Orders cannot be confirmed without a backend connection. Reconnect and try again."
          />
        )}

        <section
          className="py-4 space-y-1.5"
          style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold">Pickup window</h3>
            <StatusBadge label="Reserved locally" tone="info" />
          </div>
          <p className="text-[14px] font-semibold">{slot.label}</p>
          <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            {slot.stall} · Express mobile pickup lane
          </p>
        </section>

        <section className="py-3 space-y-2 text-[14px]">
          <h3 className="text-[15px] font-bold mb-1">Order summary</h3>
          {cart.map((entry) => {
            const p = PRODUCTS.find((x) => x.id === entry.productId);
            const v = p?.variants.find((x) => x.id === entry.variantId);
            if (!p || !v) return null;
            return (
              <div key={`${entry.productId}-${entry.variantId}`} className="flex justify-between gap-2 text-[13px]">
                <span className="truncate">
                  {entry.quantity}× {p.name} ({v.label})
                </span>
                <span className="font-semibold shrink-0">
                  {formatCurrency((p.price + v.priceDelta) * entry.quantity, locale)}
                </span>
              </div>
            );
          })}
          <div
            className="flex justify-between pt-2.5 text-[16px] font-extrabold"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <span>Total (demo)</span>
            <span>{formatCurrency(cartSubtotal, locale)}</span>
          </div>
        </section>

        <div className="space-y-2 pt-1">
          <Button
            fullWidth
            loading={submitting}
            disabled={offline || cart.length === 0}
            icon={offline ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            onClick={handleConfirm}
          >
            Confirm Demo Reservation
          </Button>
          <Button fullWidth variant="outline" onClick={popOverlay}>
            Back to Pickup Slot
          </Button>
        </div>
        </div>
      </main>
    </div>
  );
};
