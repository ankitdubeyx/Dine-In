'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StaffHeader } from '@/components/StaffHeader';
import { OrderStatusBadge } from '@/components/StatusBadge';
import { API_BASE_URL, ApiError, apiFetch } from '@/lib/api';
import { playOrderAlertChime } from '@/lib/sound';
import { formatInr, getStaffAuth } from '@/lib/storage';
import type { OrderResponse, OrderStatus, StaffProfile } from '@/lib/types';

export default function StaffOrdersDashboardPage() {
  const router = useRouter();
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [isOpen, setIsOpen] = useState<boolean>(true);
  const [acceptingOrders, setAcceptingOrders] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const soundRef = useRef<boolean>(true);
  soundRef.current = soundEnabled;

  const [kotText, setKotText] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [ordList, rest] = await Promise.all([
        apiFetch<OrderResponse[]>('/orders', { useStaffAuth: true }),
        apiFetch<{ isOpen: boolean; acceptingOrders: boolean }>('/restaurant', {
          useStaffAuth: true,
        }),
      ]);
      setOrders(ordList);
      setIsOpen(rest.isOpen);
      setAcceptingOrders(rest.acceptingOrders);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/kitchen/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Failed to load orders');
    }
  }, [router]);

  useEffect(() => {
    const auth = getStaffAuth();
    if (!auth) {
      router.push('/kitchen/login');
      return;
    }
    setStaff(auth.staff);
    void loadData();

    const es = new EventSource(
      `${API_BASE_URL}/realtime/staff/events?accessToken=${encodeURIComponent(auth.accessToken)}`,
    );

    es.addEventListener('order.placed', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as {
          alertSound?: boolean;
        };
        if (parsed.alertSound && soundRef.current) {
          playOrderAlertChime();
        }
      } catch {
        // Ignore parse error
      }
      void loadData();
    });

    es.addEventListener('order.status_changed', () => void loadData());
    es.addEventListener('bill.updated', () => void loadData());

    const timer = window.setInterval(() => void loadData(), 15000);
    return () => {
      es.close();
      window.clearInterval(timer);
    };
  }, [router, loadData]);

  const toggleRestaurantStatus = async (patch: {
    isOpen?: boolean;
    acceptingOrders?: boolean;
  }) => {
    try {
      const updated = await apiFetch<{
        isOpen: boolean;
        acceptingOrders: boolean;
      }>('/restaurant/status', {
        method: 'PATCH',
        useStaffAuth: true,
        body: JSON.stringify(patch),
      });
      setIsOpen(updated.isOpen);
      setAcceptingOrders(updated.acceptingOrders);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update status');
    }
  };

  const handleAccept = async (orderId: string) => {
    await apiFetch(`/orders/${orderId}/accept`, {
      method: 'POST',
      useStaffAuth: true,
    });
    await loadData();
  };

  const handleRejectSubmit = async () => {
    if (!rejectTarget || !rejectReason.trim()) return;
    await apiFetch(`/orders/${rejectTarget}/reject`, {
      method: 'POST',
      useStaffAuth: true,
      body: JSON.stringify({ reason: rejectReason.trim() }),
    });
    setRejectTarget(null);
    setRejectReason('');
    await loadData();
  };

  const handleTransition = async (
    orderId: string,
    status: 'preparing' | 'served',
  ) => {
    await apiFetch(`/orders/${orderId}/status`, {
      method: 'PATCH',
      useStaffAuth: true,
      body: JSON.stringify({ status }),
    });
    await loadData();
  };

  const handleCancel = async (orderId: string) => {
    await apiFetch(`/orders/${orderId}/cancel`, {
      method: 'POST',
      useStaffAuth: true,
      body: JSON.stringify({ reason: 'Cancelled by staff' }),
    });
    await loadData();
  };

  const handleOpenKot = async (orderId: string) => {
    const text = await apiFetch<string>(`/orders/${orderId}/kot`, {
      useStaffAuth: true,
    });
    setKotText(text);
  };

  const columns: Array<{ title: string; status: OrderStatus; accent: string }> = [
    { title: 'New (Pending Accept)', status: 'placed', accent: 'border-t-[#D97706]' },
    { title: 'Accepted', status: 'accepted', accent: 'border-t-[#4338CA]' },
    { title: 'Preparing', status: 'preparing', accent: 'border-t-primary' },
    { title: 'Served', status: 'served', accent: 'border-t-secondary' },
  ];

  return (
    <div className="min-h-screen bg-background">
      <StaffHeader
        activeRoute="orders"
        staff={staff}
        isOpen={isOpen}
        acceptingOrders={acceptingOrders}
        onToggleOpen={() => void toggleRestaurantStatus({ isOpen: !isOpen })}
        onToggleAccepting={() =>
          void toggleRestaurantStatus({ acceptingOrders: !acceptingOrders })
        }
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((s) => !s)}
      />

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-6 space-y-5">
        {error && (
          <div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {columns.map((col) => {
            const colOrders = orders.filter((o) => o.status === col.status);
            return (
              <section
                key={col.status}
                className={`bg-surface-container-low rounded-2xl p-3.5 border border-outline-variant/60 border-t-4 ${col.accent} space-y-3`}
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-sm font-bold text-on-surface">
                    {col.title}
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest border border-outline-variant text-xs font-bold tabular-nums">
                    {colOrders.length}
                  </span>
                </div>

                {colOrders.length === 0 ? (
                  <p className="text-xs text-on-surface-variant text-center py-8">
                    No {col.status} orders
                  </p>
                ) : (
                  <div className="space-y-3">
                    {colOrders.map((order) => (
                      <article
                        key={order.id}
                        className="bg-surface-container-lowest rounded-xl p-3.5 border border-outline-variant/70 shadow-sm space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-display text-base font-bold text-on-surface">
                              Table {order.tableNumber ?? '—'} • #{order.roundNumber}
                            </p>
                            <p className="text-[11px] text-on-surface-variant">
                              {new Date(order.createdAt).toLocaleTimeString(
                                'en-IN',
                                { hour: '2-digit', minute: '2-digit' },
                              )}{' '}
                              • {order.placedBy}
                            </p>
                          </div>
                          <OrderStatusBadge status={order.status} />
                        </div>

                        <ul className="space-y-1.5 text-xs border-t border-b border-outline-variant/40 py-2">
                          {order.items.map((item) => (
                            <li key={item.id} className="space-y-0.5">
                              <div className="flex justify-between font-medium text-on-surface">
                                <span>
                                  <strong className="text-primary tabular-nums">
                                    {item.quantity}×
                                  </strong>{' '}
                                  {item.itemName}
                                  {item.variantName ? ` (${item.variantName})` : ''}
                                </span>
                                <span className="tabular-nums">
                                  {formatInr(item.lineTotal)}
                                </span>
                              </div>
                              {item.addonNames.length > 0 && (
                                <p className="text-[11px] text-on-surface-variant pl-4">
                                  + {item.addonNames.join(', ')}
                                </p>
                              )}
                              {item.spiceLevel && (
                                <p className="text-[11px] text-primary pl-4 capitalize">
                                  Spice: {item.spiceLevel}
                                </p>
                              )}
                              {item.notes && (
                                <p className="text-[11px] italic text-outline pl-4">
                                  Note: {item.notes}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>

                        {order.notes && (
                          <p className="text-xs bg-surface-container rounded-lg px-2.5 py-1.5 text-on-surface">
                            <strong>Order note:</strong> {order.notes}
                          </p>
                        )}

                        <div className="flex flex-wrap gap-2">
                          {order.status === 'placed' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleAccept(order.id)}
                                className="flex-1 min-h-[40px] px-3 rounded-lg bg-secondary text-on-secondary text-xs font-semibold flex items-center justify-center gap-1"
                              >
                                <span className="material-symbols-outlined text-[16px]">
                                  check_circle
                                </span>
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => setRejectTarget(order.id)}
                                className="min-h-[40px] px-3 rounded-lg bg-error-container text-on-error-container text-xs font-semibold"
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {order.status === 'accepted' && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleTransition(order.id, 'preparing')
                              }
                              className="flex-1 min-h-[40px] px-3 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                            >
                              Start Preparing
                            </button>
                          )}

                          {order.status === 'preparing' && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleTransition(order.id, 'served')
                              }
                              className="flex-1 min-h-[40px] px-3 rounded-lg bg-secondary text-on-secondary text-xs font-semibold"
                            >
                              Mark Served
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleOpenKot(order.id)}
                            className="min-h-[40px] px-2.5 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-container"
                            title="Print KOT"
                          >
                            KOT
                          </button>

                          {order.status !== 'served' && (
                            <button
                              type="button"
                              onClick={() => void handleCancel(order.id)}
                              className="min-h-[40px] px-2.5 rounded-lg border border-outline-variant text-xs font-semibold text-error hover:bg-error-container/50"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </main>

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant space-y-4">
            <h3 className="font-display text-lg font-bold text-on-surface">
              Reject Order
            </h3>
            <input
              type="text"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason (e.g. Out of Paneer)"
              className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejectTarget(null);
                  setRejectReason('');
                }}
                className="min-h-[40px] px-4 rounded-lg border border-outline-variant text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRejectSubmit()}
                className="min-h-[40px] px-4 rounded-lg bg-error text-on-error text-xs font-semibold"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KOT Print Modal */}
      {kotText !== null && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant space-y-4">
            <div className="flex items-center justify-between no-print">
              <h3 className="font-display text-lg font-bold text-on-surface">
                Kitchen Order Ticket (KOT)
              </h3>
              <button
                type="button"
                onClick={() => setKotText(null)}
                className="w-9 h-9 rounded-lg hover:bg-surface-container flex items-center justify-center"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <pre className="bg-surface-container-low p-4 rounded-xl text-xs font-mono whitespace-pre-wrap border border-outline-variant/60">
              {kotText}
            </pre>
            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[18px]">
                  print
                </span>
                Print Thermal KOT
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
