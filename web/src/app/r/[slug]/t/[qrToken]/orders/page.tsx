'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { CustomerHeader } from '@/components/CustomerHeader';
import { OrderStatusBadge } from '@/components/StatusBadge';
import { API_BASE_URL, ApiError, apiFetch } from '@/lib/api';
import {
  formatInr,
  getCustomerSession,
  type StoredCustomerSession,
} from '@/lib/storage';
import type { OrderResponse } from '@/lib/types';

export default function CustomerOrdersPage() {
  const params = useParams<{ slug: string; qrToken: string }>();
  const router = useRouter();
  const { slug, qrToken } = params;

  const [session, setSession] = useState<StoredCustomerSession | null>(null);
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [requestingBill, setRequestingBill] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrders = useCallback(async (sess: StoredCustomerSession) => {
    try {
      const data = await apiFetch<OrderResponse[]>(
        `/sessions/${sess.sessionId}/orders`,
        { sessionToken: sess.sessionToken },
      );
      setOrders([...data].reverse());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load orders');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const sess = getCustomerSession(slug, qrToken);
    if (!sess) {
      setLoading(false);
      setError('No active table session found. Please scan your table QR.');
      return;
    }
    setSession(sess);
    void fetchOrders(sess);

    const sseUrl = `${API_BASE_URL}/sessions/${sess.sessionId}/events?token=${encodeURIComponent(sess.sessionToken)}`;
    const es = new EventSource(sseUrl);

    const reload = () => {
      void fetchOrders(sess);
    };
    es.addEventListener('order.placed', reload);
    es.addEventListener('order.status_changed', reload);
    es.addEventListener('bill.updated', reload);
    es.addEventListener('session.updated', reload);

    const pollTimer = window.setInterval(reload, 15000);

    return () => {
      es.close();
      window.clearInterval(pollTimer);
    };
  }, [slug, qrToken, fetchOrders]);

  const handleRequestBill = async () => {
    if (!session) return;
    setRequestingBill(true);
    setError(null);
    try {
      await apiFetch(`/sessions/${session.sessionId}/request-bill`, {
        method: 'POST',
        sessionToken: session.sessionToken,
      });
      router.push(`/r/${slug}/t/${qrToken}/bill`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to request bill yet',
      );
      setRequestingBill(false);
    }
  };

  const hasBillableOrders = orders.some(
    (o) =>
      o.status === 'accepted' ||
      o.status === 'preparing' ||
      o.status === 'served',
  );

  return (
    <div className="min-h-screen bg-background pb-28">
      <CustomerHeader
        slug={slug}
        qrToken={qrToken}
        title={`Your Orders${session ? ` • Table ${session.tableNumber}` : ''}`}
        subtitle={session?.restaurantName}
        activeTab="orders"
      />

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        <div className="flex items-center justify-between px-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-secondary">
            <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
            Live Kitchen Updates
          </span>
          <span className="text-xs text-on-surface-variant">
            {orders.length} {orders.length === 1 ? 'round' : 'rounds'}
          </span>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
            {error}
          </div>
        )}

        {loading ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant text-center text-sm text-on-surface-variant">
            Loading orders...
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant text-center space-y-4">
            <span className="material-symbols-outlined text-[42px] text-outline">
              receipt_long
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface">
                No orders placed yet
              </h2>
              <p className="text-sm text-on-surface-variant mt-1">
                Browse the menu and send your first round to the kitchen.
              </p>
            </div>
            <Link
              href={`/r/${slug}/t/${qrToken}`}
              className="inline-flex min-h-[48px] px-5 rounded-lg bg-primary text-on-primary font-semibold text-sm items-center justify-center"
            >
              Open Menu
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <section
                key={order.id}
                className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/80 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-outline-variant/40">
                  <div>
                    <h2 className="font-display text-base font-bold text-on-surface">
                      Round #{order.roundNumber}
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      {new Date(order.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      • Placed by {order.placedBy}
                    </p>
                  </div>
                  <OrderStatusBadge status={order.status} />
                </div>

                {order.rejectionReason && (
                  <p className="text-xs text-error bg-error-container/50 rounded-lg px-3 py-2">
                    Note: {order.rejectionReason}
                  </p>
                )}

                <ul className="space-y-2">
                  {order.items.map((item) => (
                    <li
                      key={item.id}
                      className={`flex items-start justify-between gap-3 text-sm ${
                        item.isVoided ? 'line-through text-outline' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-primary mr-1.5 tabular-nums">
                          {item.quantity}×
                        </span>
                        <span className="font-medium text-on-surface">
                          {item.itemName}
                          {item.variantName ? ` (${item.variantName})` : ''}
                        </span>
                        {item.addonNames.length > 0 && (
                          <p className="text-xs text-on-surface-variant ml-5">
                            + {item.addonNames.join(', ')}
                          </p>
                        )}
                      </div>
                      <span className="font-medium tabular-nums text-on-surface shrink-0">
                        {formatInr(item.lineTotal ?? 0)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="pt-2 border-t border-outline-variant/40 flex items-center justify-between text-sm font-bold">
                  <span className="text-on-surface-variant">Round Subtotal</span>
                  <span className="tabular-nums text-on-surface">
                    {formatInr(order.subtotal ?? 0)}
                  </span>
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      <div className="fixed bottom-0 inset-x-0 z-40 px-4 pb-safe pt-3 bg-surface-container-lowest border-t border-outline-variant/60">
        <div className="max-w-lg mx-auto flex items-center gap-3">
          <Link
            href={`/r/${slug}/t/${qrToken}`}
            className="flex-1 min-h-[48px] rounded-xl border border-outline-variant bg-surface-container-lowest hover:bg-surface-container text-on-surface font-semibold text-sm flex items-center justify-center"
          >
            + Order More Items
          </Link>
          <button
            type="button"
            disabled={!hasBillableOrders || requestingBill}
            onClick={handleRequestBill}
            className="flex-1 min-h-[48px] rounded-xl bg-primary hover:bg-primary-container disabled:opacity-50 text-on-primary font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">
              receipt_long
            </span>
            {requestingBill ? 'Preparing Bill...' : 'Request Bill'}
          </button>
        </div>
      </div>
    </div>
  );
}
