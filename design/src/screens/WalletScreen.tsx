import React from 'react';
import { Bell, Gift, QrCode, RefreshCw, ShoppingBag, Ticket } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppBar } from '../components/ui/AppBar';
import {
  CouponCard,
  OrderTimeline,
  QRPass,
  TicketCard,
} from '../components/ui/Cards';
import {
  Banner,
  Button,
  EmptyState,
  SegmentedControl,
  StatusBadge,
} from '../components/ui/Primitives';
import { formatCurrency, tr } from '../utils/i18n';

/* ── Main Wallet Tab ──────────────────────────────────────────────── */
export const WalletScreen: React.FC = () => {
  const {
    walletSubTab,
    setWalletSubTab,
    tickets,
    orders,
    coupons,
    saveCoupon,
    redeemCoupon,
    pushOverlay,
    setActiveTab,
    settings,
  } = useApp();
  const locale = settings.locale;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Wallet" />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6 pb-8 oc-animate-in">
        <div className="oc-container space-y-4">
        <SegmentedControl
          value={walletSubTab}
          onChange={setWalletSubTab}
          options={[
            { id: 'tickets', label: tr(locale, 'tickets'), badge: tickets.length },
            { id: 'orders', label: tr(locale, 'orders'), badge: orders.length },
            { id: 'rewards', label: tr(locale, 'rewards'), badge: coupons.length },
          ]}
        />

        {walletSubTab === 'tickets' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {tickets.length === 0 ? (
              <div className="md:col-span-12">
              <EmptyState
                icon={<Ticket className="w-6 h-6" />}
                title="No tickets yet"
                description="Book simulated tickets from Explore to see entry QR passes here."
                actionLabel="Browse Events"
                onAction={() => setActiveTab('explore')}
              />
              </div>
            ) : (
              tickets.map((t, idx) => (
                <div
                  key={t.id}
                  className={`oc-bento-tile px-5 ${idx === 0 ? 'md:col-span-7' : 'md:col-span-5'}`}
                >
                  <TicketCard
                    ticket={t}
                    onOpen={() => pushOverlay({ type: 'ticket-detail', ticketId: t.id })}
                  />
                </div>
              ))
            )}
          </div>
        )}

        {walletSubTab === 'orders' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {orders.length === 0 ? (
              <div className="md:col-span-12">
              <EmptyState
                icon={<ShoppingBag className="w-6 h-6" />}
                title="No snack orders"
                description="Reserve warm drinks or merch in Shop to skip lines with a pickup pass."
                actionLabel="Browse Shop"
                onAction={() => setActiveTab('shop')}
              />
              </div>
            ) : (
              orders.map((ord, idx) => (
                <div
                  key={ord.id}
                  className={`oc-bento-tile p-5 space-y-3 ${idx === 0 ? 'md:col-span-7' : 'md:col-span-5'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[16px] font-bold">
                        {ord.code} · {ord.stall}
                      </p>
                      <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                        Pickup {ord.slotLabel} · {formatCurrency(ord.total, locale)}
                      </p>
                    </div>
                    <StatusBadge
                      label={ord.status}
                      tone={
                        ord.status === 'ready'
                          ? 'success'
                          : ord.status === 'cancelled' || ord.status === 'expired'
                            ? 'error'
                            : 'primary'
                      }
                      dot
                    />
                  </div>
                  <OrderTimeline status={ord.status} />
                  <Button
                    fullWidth
                    size="md"
                    variant="secondary"
                    icon={<QrCode className="w-4 h-4" />}
                    onClick={() => pushOverlay({ type: 'pickup-pass', orderId: ord.id })}
                  >
                    View Pickup Pass
                  </Button>
                </div>
              ))
            )}
          </div>
        )}

        {walletSubTab === 'rewards' && (
          <div className="space-y-3">
            <Banner
              tone="info"
              compact
              message="Coupons are never auto-redeemed. Tap Save or Claim manually when you are ready."
            />
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {coupons.length === 0 ? (
              <div className="md:col-span-12">
              <EmptyState
                icon={<Gift className="w-6 h-6" />}
                title="No offers available"
                description="Check back during the festival for new attendee perks."
                actionLabel="Explore Offers"
                onAction={() => setActiveTab('home')}
              />
              </div>
            ) : (
              coupons.map((c, idx) => (
                <div
                  key={c.id}
                  className={`px-5 ${
                    c.kind === 'sponsor' ? 'oc-bento-muted' : 'oc-bento-tint-amber'
                  } ${idx === 0 ? 'md:col-span-7' : 'md:col-span-5'}`}
                >
                  <CouponCard
                    coupon={c}
                    onSave={() => saveCoupon(c.id)}
                    onRedeem={() => redeemCoupon(c.id)}
                  />
                </div>
              ))
            )}
            </div>
          </div>
        )}
        </div>
      </main>
    </div>
  );
};

/* ── Ticket Detail Overlay ────────────────────────────────────────── */
export const TicketDetailScreen: React.FC<{ ticketId: string }> = ({ ticketId }) => {
  const { tickets, popOverlay, settings } = useApp();
  const ticket = tickets.find((t) => t.id === ticketId) ?? tickets[0];
  if (!ticket) return null;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Ticket Pass" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-4">
        <QRPass
          value={`OPTICCROWD:TICKET:${ticket.code}`}
          label={ticket.code}
          sublabel={`${ticket.eventTitle} · ${ticket.tierName} (×${ticket.quantity})`}
          isDemo={ticket.isDemo}
        />

        <section
          className="py-4 space-y-2.5 text-[13px]"
          style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-secondary)' }}>Venue</span>
            <span className="font-semibold">{ticket.venue}</span>
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-secondary)' }}>Date &amp; time</span>
            <span className="font-semibold">{ticket.dateLabel}</span>
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-secondary)' }}>Zone / Stage</span>
            <span className="font-semibold">{ticket.zone}</span>
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-secondary)' }}>Total</span>
            <span className="font-bold">{formatCurrency(ticket.total, settings.locale)}</span>
          </div>
        </section>

        <Banner
          tone="info"
          compact
          title="Entry guidance"
          message="Present this pass at Gate A or East Terrace. Keep brightness moderate in night mode for quick optical scanning."
        />
        </div>
      </main>
    </div>
  );
};

/* ── Pickup Pass Overlay (with demo fulfilment progression) ───────── */
export const PickupPassScreen: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { orders, advanceOrderStatus, cancelOrder, popOverlay, pushOverlay, settings } = useApp();
  const order = orders.find((o) => o.id === orderId) ?? orders[0];
  if (!order) return null;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Pickup Pass" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-4">
        <QRPass
          value={`OPTICCROWD:PICKUP:${order.token}`}
          label={order.token}
          sublabel={`${order.stall} · Window ${order.slotLabel}`}
          isDemo
          size={196}
        />

        <section
          className="py-4 space-y-3"
          style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold">Order {order.code}</h3>
            <StatusBadge
              label={order.status}
              tone={order.status === 'ready' ? 'success' : order.status === 'cancelled' ? 'error' : 'primary'}
              dot
            />
          </div>
          <OrderTimeline status={order.status} />

          <div className="pt-2 space-y-1.5 text-[13px]" style={{ borderTop: '1px solid var(--border)' }}>
            {order.items.map((item, idx) => (
              <div key={idx} className="flex justify-between gap-2">
                <span>
                  {item.quantity}× {item.name} · {item.variant}
                </span>
                <span className="font-semibold">
                  {formatCurrency(item.unitPrice * item.quantity, settings.locale)}
                </span>
              </div>
            ))}
            <div className="flex justify-between pt-2 font-extrabold text-[15px]">
              <span>Total</span>
              <span>{formatCurrency(order.total, settings.locale)}</span>
            </div>
          </div>
        </section>

        {/* Prototype fulfilment simulation */}
        {order.status !== 'collected' && order.status !== 'cancelled' && (
          <div className="space-y-2">
            <Button
              fullWidth
              variant="secondary"
              icon={<RefreshCw className="w-4 h-4" />}
              onClick={() => advanceOrderStatus(order.id)}
            >
              Simulate vendor progress ({order.status} → next)
            </Button>
            {order.status === 'reserved' && (
              <Button fullWidth variant="outline" onClick={() => cancelOrder(order.id)}>
                Cancel Demo Reservation
              </Button>
            )}
          </div>
        )}

        <Button
          fullWidth
          variant="ghost"
          onClick={() => pushOverlay({ type: 'help' })}
        >
          Need help with this pickup?
        </Button>
        </div>
      </main>
    </div>
  );
};

/* ── Notifications Overlay ────────────────────────────────────────── */
export const NotificationsScreen: React.FC = () => {
  const { announcements, markAllAnnouncementsRead, popOverlay } = useApp();

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar
        title="Updates"
        onBack={popOverlay}
        rightSlot={
          <button
            type="button"
            onClick={markAllAnnouncementsRead}
            className="text-[12px] font-bold px-2.5 min-h-[36px] rounded-full cursor-pointer"
            style={{ color: 'var(--primary-ink)' }}
          >
            Mark read
          </button>
        }
      />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-2.5">
        {announcements.length === 0 ? (
          <EmptyState
            icon={<Bell className="w-6 h-6" />}
            title="All caught up"
            description="Operational updates and show alerts will appear here."
          />
        ) : (
          announcements.map((a) => (
            <Banner
              key={a.id}
              tone={a.severity}
              title={`${a.timestamp} · ${a.title}${a.read ? '' : ' (New)'}`}
              message={a.body}
            />
          ))
        )}
        </div>
      </main>
    </div>
  );
};
