'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  OrderAlertToast,
  type OrderPopupAlert,
} from '@/components/OrderAlertToast';
import { StaffHeader } from '@/components/StaffHeader';
import { OrderStatusBadge } from '@/components/StatusBadge';
import { API_BASE_URL, ApiError, apiFetch } from '@/lib/api';
import { playOrderAlertChime } from '@/lib/sound';
import { formatInr, getStaffAuth } from '@/lib/storage';
import type {
  BillResponse,
  MenuCategory,
  OrderResponse,
  PaymentMethod,
  StaffProfile,
  TableLiveStatus,
  TableRecord,
} from '@/lib/types';

const LIVE_BADGE: Record<
  TableLiveStatus,
  { label: string; badgeClass: string; borderClass: string }
> = {
  free: {
    label: 'Free',
    badgeClass: 'bg-surface-container text-on-surface-variant',
    borderClass: 'border-outline-variant/70',
  },
  pending_session: {
    label: 'Scanned (Pending)',
    badgeClass: 'bg-[#FEF3C7] text-[#D97706]',
    borderClass: 'border-[#F59E0B]/60',
  },
  pending_orders: {
    label: 'Pending Orders',
    badgeClass: 'bg-[#FFEDD5] text-primary',
    borderClass: 'border-primary',
  },
  occupied: {
    label: 'Occupied',
    badgeClass: 'bg-[#E0E7FF] text-[#4338CA]',
    borderClass: 'border-[#4338CA]/50',
  },
  bill_requested: {
    label: 'Bill Requested',
    badgeClass: 'bg-error-container text-error',
    borderClass: 'border-error',
  },
  paid: {
    label: 'Paid',
    badgeClass: 'bg-secondary-fixed text-on-secondary-fixed',
    borderClass: 'border-secondary',
  },
};

export default function StaffTablesGridPage() {
  const router = useRouter();
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [tables, setTables] = useState<TableRecord[]>([]);
  const [filter, setFilter] = useState<'all' | TableLiveStatus>('all');
  const [isOpen, setIsOpen] = useState(true);
  const [acceptingOrders, setAcceptingOrders] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundRef = useRef(true);
  soundRef.current = soundEnabled;

  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [orderAlerts, setOrderAlerts] = useState<OrderPopupAlert[]>([]);

  const pushOrderAlert = useCallback((alert: OrderPopupAlert) => {
    setOrderAlerts((prev) => {
      if (prev.some((a) => a.id === alert.id)) return prev;
      return [alert, ...prev];
    });
    window.setTimeout(() => {
      setOrderAlerts((prev) => prev.filter((a) => a.id !== alert.id));
    }, 10000);
  }, []);

  // Move / Merge modals
  const [moveFromTable, setMoveFromTable] = useState<TableRecord | null>(null);
  const [moveTargetId, setMoveTargetId] = useState('');
  const [mergeSourceIds, setMergeSourceIds] = useState<string[]>([]);
  const [mergeTargetSessionId, setMergeTargetSessionId] = useState('');
  const [showMergeModal, setShowMergeModal] = useState(false);

  // Staff manual order modal
  const [orderForTable, setOrderForTable] = useState<TableRecord | null>(null);
  const [staffMenu, setStaffMenu] = useState<MenuCategory[]>([]);
  const [manualItems, setManualItems] = useState<Record<string, number>>({});

  // Session & Bill settlement drawer
  const [activeTable, setActiveTable] = useState<TableRecord | null>(null);
  const [sessionOrders, setSessionOrders] = useState<OrderResponse[]>([]);
  const [sessionBill, setSessionBill] = useState<BillResponse | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
  const [payRef, setPayRef] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'flat'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [discountReason, setDiscountReason] = useState('');

  const loadTables = useCallback(async (): Promise<TableRecord[]> => {
    try {
      const [tbls, rest] = await Promise.all([
        apiFetch<TableRecord[]>('/tables', { useStaffAuth: true }),
        apiFetch<{ isOpen: boolean; acceptingOrders: boolean }>('/restaurant', {
          useStaffAuth: true,
        }),
      ]);
      setTables(tbls);
      setIsOpen(rest.isOpen);
      setAcceptingOrders(rest.acceptingOrders);
      return tbls;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/admin/login');
        return [];
      }
      setError(err instanceof ApiError ? err.message : 'Failed to load tables');
      return [];
    }
  }, [router]);

  useEffect(() => {
    const auth = getStaffAuth();
    if (!auth) {
      router.push('/admin/login');
      return;
    }
    if (auth.staff.role === 'kitchen') {
      router.replace('/kitchen');
      return;
    }
    setStaff(auth.staff);
    void loadTables();

    const es = new EventSource(
      `${API_BASE_URL}/realtime/staff/events?accessToken=${encodeURIComponent(auth.accessToken)}`,
    );

    const onOrderPlaced = (ev: Event) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as {
          alertSound?: boolean;
          orderId?: string;
          tableNumber?: string | null;
          roundNumber?: number;
          placedBy?: string;
        };
        if (parsed.alertSound && soundRef.current) {
          playOrderAlertChime();
        }
        pushOrderAlert({
          id: parsed.orderId ?? `${Date.now()}-${Math.random()}`,
          tableNumber: parsed.tableNumber,
          roundNumber: parsed.roundNumber,
          placedBy: parsed.placedBy,
        });
      } catch {
        // Ignore parse error
      }
      void loadTables();
    };

    const onAlert = (ev: Event) => {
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
      void loadTables();
    };

    es.addEventListener('order.placed', onOrderPlaced);
    es.addEventListener('bill.updated', onAlert);
    es.addEventListener('table.status_changed', () => void loadTables());
    es.addEventListener('session.updated', () => void loadTables());

    const timer = window.setInterval(() => void loadTables(), 15000);
    return () => {
      es.close();
      window.clearInterval(timer);
    };
  }, [router, loadTables, pushOrderAlert]);

  const loadSessionDrawer = async (table: TableRecord) => {
    if (!table.currentSessionId) return;
    setActiveTable(table);
    setError(null);
    try {
      const [ords, bills] = await Promise.all([
        apiFetch<OrderResponse[]>(
          `/orders?sessionId=${table.currentSessionId}`,
          { useStaffAuth: true },
        ),
        apiFetch<Array<{ id: string }>>(
          `/bills?sessionId=${table.currentSessionId}`,
          { useStaffAuth: true },
        ),
      ]);
      setSessionOrders(ords);
      if (bills[0]?.id) {
        const fullBill = await apiFetch<BillResponse>(`/bills/${bills[0].id}`, {
          useStaffAuth: true,
        });
        setSessionBill(fullBill);
      } else {
        setSessionBill(null);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load session details',
      );
    }
  };

  const handleOpenSession = async (table: TableRecord) => {
    try {
      await apiFetch(`/tables/${table.id}/open-session`, {
        method: 'POST',
        useStaffAuth: true,
        body: JSON.stringify({}),
      });
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to open table');
    }
  };

  const handleMoveSession = async () => {
    if (!moveFromTable || !moveTargetId) return;
    try {
      await apiFetch(`/tables/${moveFromTable.id}/move-session`, {
        method: 'POST',
        useStaffAuth: true,
        body: JSON.stringify({ targetTableId: moveTargetId }),
      });
      setMoveFromTable(null);
      setMoveTargetId('');
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Move failed');
    }
  };

  const handleMergeTables = async () => {
    if (mergeSourceIds.length === 0 || !mergeTargetSessionId) {
      setError('Select at least one table to merge and a target session.');
      return;
    }
    try {
      await apiFetch('/tables/merge', {
        method: 'POST',
        useStaffAuth: true,
        body: JSON.stringify({
          sourceTableIds: mergeSourceIds,
          targetSessionId: mergeTargetSessionId,
        }),
      });
      setShowMergeModal(false);
      setMergeSourceIds([]);
      setMergeTargetSessionId('');
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Merge failed');
    }
  };

  const openManualOrderModal = async (table: TableRecord) => {
    setOrderForTable(table);
    setManualItems({});
    if (staffMenu.length === 0) {
      const menu = await apiFetch<MenuCategory[]>('/menu', {
        useStaffAuth: true,
      });
      setStaffMenu(menu);
    }
  };

  const submitManualOrder = async () => {
    if (!orderForTable?.currentSessionId) return;
    const items = Object.entries(manualItems)
      .filter(([, qty]) => qty > 0)
      .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
    if (items.length === 0) return;

    try {
      await apiFetch('/orders', {
        method: 'POST',
        useStaffAuth: true,
        body: JSON.stringify({
          sessionId: orderForTable.currentSessionId,
          autoAccept: true,
          items,
        }),
      });
      setOrderForTable(null);
      setActionMsg(`Order placed for Table ${orderForTable.number}`);
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Manual order failed');
    }
  };

  const handleApplyOwnerDiscount = async () => {
    if (!sessionBill || !discountValue || !discountReason.trim()) return;
    try {
      const updated = await apiFetch<BillResponse>(
        `/bills/${sessionBill.id}/discount`,
        {
          method: 'POST',
          useStaffAuth: true,
          body: JSON.stringify({
            type: discountType,
            value: Number(discountValue),
            reason: discountReason.trim(),
          }),
        },
      );
      setSessionBill(updated);
      setDiscountValue('');
      setDiscountReason('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Discount failed');
    }
  };

  const handleMarkPaid = async () => {
    if (!sessionBill) return;
    try {
      const paid = await apiFetch<BillResponse>(
        `/bills/${sessionBill.id}/mark-paid`,
        {
          method: 'POST',
          useStaffAuth: true,
          body: JSON.stringify({
            method: payMethod,
            reference: payRef.trim() || undefined,
          }),
        },
      );
      setPayRef('');
      if (activeTable?.currentSessionId) {
        await apiFetch(`/sessions/${activeTable.currentSessionId}/close`, {
          method: 'POST',
          useStaffAuth: true,
          body: JSON.stringify({}),
        });
        setActiveTable(null);
        setSessionBill(null);
      } else {
        setSessionBill(paid);
      }
      setActionMsg(`Bill marked paid (${paid.invoiceNumber}) — table is now free`);
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Payment failed');
    }
  };

  const handleCloseSession = async (force = false) => {
    if (!activeTable?.currentSessionId) return;
    setError(null);
    try {
      await apiFetch(`/sessions/${activeTable.currentSessionId}/close`, {
        method: 'POST',
        useStaffAuth: true,
        body: JSON.stringify(force ? { force: true } : {}),
      });
      setActiveTable(null);
      setSessionBill(null);
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Close session failed');
    }
  };

  const toggleStatus = async (patch: {
    isOpen?: boolean;
    acceptingOrders?: boolean;
  }) => {
    const res = await apiFetch<{ isOpen: boolean; acceptingOrders: boolean }>(
      '/restaurant/status',
      {
        method: 'PATCH',
        useStaffAuth: true,
        body: JSON.stringify(patch),
      },
    );
    setIsOpen(res.isOpen);
    setAcceptingOrders(res.acceptingOrders);
  };

  const filteredTables =
    filter === 'all'
      ? tables
      : tables.filter((t) => t.liveStatus === filter);

  const freeTables = tables.filter((t) => t.liveStatus === 'free' && t.isActive);
  const openSessions = tables.filter((t) => t.currentSessionId !== null);

  return (
    <div className="min-h-screen bg-background">
      <OrderAlertToast
        alerts={orderAlerts}
        onDismiss={(id) =>
          setOrderAlerts((prev) => prev.filter((a) => a.id !== id))
        }
      />
      <StaffHeader
        activeRoute="tables"
        staff={staff}
        isOpen={isOpen}
        acceptingOrders={acceptingOrders}
        onToggleOpen={() => void toggleStatus({ isOpen: !isOpen })}
        onToggleAccepting={() =>
          void toggleStatus({ acceptingOrders: !acceptingOrders })
        }
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((s) => !s)}
      />

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${tables.length})` },
                { id: 'free', label: 'Free' },
                { id: 'occupied', label: 'Occupied' },
                { id: 'pending_orders', label: 'Pending Orders' },
                { id: 'bill_requested', label: 'Bill Requested' },
                { id: 'paid', label: 'Paid' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[40px] px-4 rounded-full text-xs font-semibold border transition-colors ${
                  filter === tab.id
                    ? 'bg-on-surface text-on-primary border-on-surface'
                    : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowMergeModal(true);
            }}
            className="min-h-[42px] px-4 rounded-lg border border-outline-variant bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[18px]">
              call_merge
            </span>
            Merge Tables
          </button>
        </div>

        {error && !activeTable && !moveFromTable && !showMergeModal && !orderForTable && (
          <div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium flex justify-between">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="font-bold"
            >
              ×
            </button>
          </div>
        )}

        {actionMsg && !activeTable && (
          <div className="p-3.5 rounded-xl bg-secondary-fixed text-on-secondary-fixed text-sm font-medium flex justify-between">
            <span>{actionMsg}</span>
            <button
              type="button"
              onClick={() => setActionMsg(null)}
              className="font-bold"
            >
              ×
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredTables.map((table) => {
            const style = LIVE_BADGE[table.liveStatus];
            return (
              <article
                key={table.id}
                className={`bg-surface-container-lowest rounded-2xl p-4 border-2 shadow-sm flex flex-col justify-between gap-4 ${style.borderClass}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-on-surface">
                      Table {table.number}
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      {table.name ? `${table.name} • ` : ''}
                      {table.capacity} seats
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold ${style.badgeClass}`}
                  >
                    {style.label}
                  </span>
                </div>

                {table.currentSession &&
                  table.currentSession.pendingOrdersCount > 0 && (
                    <p className="text-xs font-semibold text-primary">
                      {table.currentSession.pendingOrdersCount} order(s) waiting
                      for acceptance
                    </p>
                  )}

                <div className="flex flex-wrap gap-2">
                  {!table.currentSessionId ? (
                    <button
                      type="button"
                      onClick={() => void handleOpenSession(table)}
                      className="flex-1 min-h-[42px] rounded-lg bg-primary text-on-primary text-xs font-semibold"
                    >
                      Open Session
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void loadSessionDrawer(table)}
                        className="flex-1 min-h-[42px] rounded-lg bg-on-surface text-on-primary text-xs font-semibold"
                      >
                        View Session / Bill
                      </button>
                      <button
                        type="button"
                        onClick={() => void openManualOrderModal(table)}
                        className="min-h-[42px] px-3 rounded-lg bg-primary-fixed text-on-primary-fixed text-xs font-semibold"
                        title="Order for Table"
                      >
                        + Order
                      </button>
                      <button
                        type="button"
                        onClick={() => setMoveFromTable(table)}
                        className="min-h-[42px] px-2.5 rounded-lg border border-outline-variant text-xs font-semibold"
                        title="Move Session"
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          swap_horiz
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </main>

      {/* Move Session Modal */}
      {moveFromTable && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant space-y-4">
            <h3 className="font-display text-lg font-bold">
              Move Table {moveFromTable.number} Session
            </h3>
            {error && (
              <div className="p-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium">
                {error}
              </div>
            )}
            <select
              value={moveTargetId}
              onChange={(e) => setMoveTargetId(e.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm"
            >
              <option value="">Select destination free table...</option>
              {freeTables.map((t) => (
                <option key={t.id} value={t.id}>
                  Table {t.number} {t.name ? `(${t.name})` : ''}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveFromTable(null)}
                className="min-h-[40px] px-4 rounded-lg border border-outline-variant text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleMoveSession()}
                className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold"
              >
                Move Session
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Merge Tables Modal */}
      {showMergeModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant space-y-4">
            <h3 className="font-display text-lg font-bold">Merge Tables</h3>
            {error && (
              <div className="p-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium">
                {error}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Target Active Session
                </label>
                <select
                  value={mergeTargetSessionId}
                  onChange={(e) => {
                    const targetId = e.target.value;
                    setMergeTargetSessionId(targetId);
                    setMergeSourceIds((prev) =>
                      prev.filter((id) => {
                        const tbl = tables.find((t) => t.id === id);
                        return tbl?.currentSessionId !== targetId;
                      }),
                    );
                  }}
                  className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm"
                >
                  <option value="">Select target table session...</option>
                  {openSessions.map((t) => (
                    <option key={t.id} value={t.currentSessionId!}>
                      Table {t.number} ({t.liveStatus})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold">
                    Select Tables to Merge Into Target ({mergeSourceIds.length} selected)
                  </label>
                  {mergeSourceIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMergeSourceIds([])}
                      className="text-[11px] font-semibold text-primary hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto p-1">
                  {tables
                    .filter(
                      (t) =>
                        !mergeTargetSessionId ||
                        t.currentSessionId !== mergeTargetSessionId,
                    )
                    .map((t) => {
                      const checked = mergeSourceIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'border-primary bg-primary-fixed/40 font-semibold'
                              : 'border-outline-variant hover:bg-surface-container-low'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setMergeSourceIds((prev) =>
                                e.target.checked
                                  ? [...prev, t.id]
                                  : prev.filter((id) => id !== t.id),
                              );
                            }}
                            className="w-4 h-4 rounded text-primary focus:ring-primary"
                          />
                          <div className="min-w-0">
                            <div className="truncate">Table {t.number}</div>
                            <div className="text-[10px] text-on-surface-variant capitalize">
                              {t.liveStatus.replace('_', ' ')}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMergeModal(false)}
                className="min-h-[40px] px-4 rounded-lg border border-outline-variant text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={mergeSourceIds.length === 0 || !mergeTargetSessionId}
                onClick={() => void handleMergeTables()}
                className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold disabled:opacity-50"
              >
                Merge {mergeSourceIds.length > 0 ? `(${mergeSourceIds.length})` : ''}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Staff Order Modal */}
      {orderForTable && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl border border-outline-variant max-h-[85vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-outline-variant/60 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                Order for Table {orderForTable.number}
              </h3>
              <button
                type="button"
                onClick={() => setOrderForTable(null)}
                className="w-9 h-9 rounded-lg hover:bg-surface-container flex items-center justify-center"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {staffMenu.map((cat) => (
                <div key={cat.id} className="space-y-2">
                  <h4 className="font-display text-sm font-bold text-on-surface-variant">
                    {cat.name}
                  </h4>
                  {cat.items
                    .filter((i) => i.isAvailable)
                    .map((item) => {
                      const q = manualItems[item.id] ?? 0;
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 py-2 border-b border-outline-variant/40"
                        >
                          <div>
                            <p className="text-sm font-semibold">{item.name}</p>
                            <p className="text-xs text-on-surface-variant tabular-nums">
                              {formatInr(item.price)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setManualItems((m) => ({
                                  ...m,
                                  [item.id]: Math.max(0, (m[item.id] ?? 0) - 1),
                                }))
                              }
                              className="w-8 h-8 rounded-lg border border-outline-variant font-bold"
                            >
                              −
                            </button>
                            <span className="w-6 text-center text-sm font-semibold tabular-nums">
                              {q}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setManualItems((m) => ({
                                  ...m,
                                  [item.id]: (m[item.id] ?? 0) + 1,
                                }))
                              }
                              className="w-8 h-8 rounded-lg bg-primary text-on-primary font-bold"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>
            <div className="p-4 border-t border-outline-variant/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOrderForTable(null)}
                className="min-h-[44px] px-4 rounded-lg border border-outline-variant text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void submitManualOrder()}
                className="min-h-[44px] px-5 rounded-lg bg-primary text-on-primary text-xs font-semibold"
              >
                Send Accepted Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session & Counter Settlement Drawer */}
      {activeTable && (
        <div className="fixed inset-0 z-50 bg-black/45 flex justify-end">
          <div className="w-full max-w-md bg-surface-container-lowest h-full overflow-y-auto p-5 space-y-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-outline-variant/60 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold">
                  Table {activeTable.number} Session
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Status: {activeTable.liveStatus}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTable(null);
                  setSessionBill(null);
                }}
                className="w-9 h-9 rounded-lg hover:bg-surface-container flex items-center justify-center"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium">
                {error}
              </div>
            )}
            {actionMsg && (
              <div className="p-3 rounded-xl bg-primary-fixed text-on-primary-fixed text-xs font-medium">
                {actionMsg}
              </div>
            )}

            <div className="space-y-2">
              <h4 className="font-display text-sm font-bold">Orders</h4>
              {sessionOrders.length === 0 ? (
                <p className="text-xs text-on-surface-variant">No orders yet.</p>
              ) : (
                sessionOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/50 space-y-1.5 text-xs"
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-bold">Round #{ord.roundNumber}</span>
                      <OrderStatusBadge status={ord.status} />
                    </div>
                    {ord.items.map((i) => (
                      <div key={i.id} className="flex justify-between">
                        <span>
                          {i.quantity}× {i.itemName}
                        </span>
                        <span className="tabular-nums">
                          {formatInr(i.lineTotal ?? 0)}
                        </span>
                      </div>
                    ))}
                    {ord.status === 'placed' && (
                      <div className="pt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/orders/${ord.id}/accept`, {
                                method: 'POST',
                                useStaffAuth: true,
                              });
                              const refreshed = await loadTables();
                              if (activeTable) {
                                const updated =
                                  refreshed.find((t) => t.id === activeTable.id) ??
                                  activeTable;
                                await loadSessionDrawer(updated);
                              }
                            } catch (err) {
                              setError(
                                err instanceof ApiError
                                  ? err.message
                                  : 'Failed to accept order',
                              );
                            }
                          }}
                          className="flex-1 min-h-[36px] rounded-lg bg-primary text-on-primary font-semibold text-xs hover:opacity-95"
                        >
                          Accept Order
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/orders/${ord.id}/reject`, {
                                method: 'POST',
                                useStaffAuth: true,
                                body: JSON.stringify({
                                  reason: 'Rejected from POS',
                                }),
                              });
                              const refreshed = await loadTables();
                              if (activeTable) {
                                const updated =
                                  refreshed.find((t) => t.id === activeTable.id) ??
                                  activeTable;
                                await loadSessionDrawer(updated);
                              }
                            } catch (err) {
                              setError(
                                err instanceof ApiError
                                  ? err.message
                                  : 'Failed to reject order',
                              );
                            }
                          }}
                          className="px-3 min-h-[36px] rounded-lg border border-error/40 text-error font-semibold text-xs hover:bg-error-container/30"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {sessionBill && sessionBill.total > 0 && (
              <div className="space-y-4 border-t border-outline-variant/60 pt-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold">
                    Counter Bill ({sessionBill.status.toUpperCase()})
                  </h4>
                  {sessionBill.invoiceNumber && (
                    <span className="text-xs font-bold text-secondary tabular-nums">
                      {sessionBill.invoiceNumber}
                    </span>
                  )}
                </div>

                <div className="text-xs space-y-1 bg-surface-container-low p-3 rounded-xl">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="tabular-nums">
                      {formatInr(sessionBill.subtotal)}
                    </span>
                  </div>
                  {sessionBill.discount > 0 && (
                    <div className="flex justify-between text-secondary">
                      <span>Discount</span>
                      <span className="tabular-nums">
                        -{formatInr(sessionBill.discount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>CGST + SGST</span>
                    <span className="tabular-nums">
                      {formatInr(sessionBill.cgst + sessionBill.sgst)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-sm pt-1 border-t border-outline-variant/50">
                    <span>Total Payable</span>
                    <span className="tabular-nums text-primary">
                      {formatInr(sessionBill.total)}
                    </span>
                  </div>
                </div>

                {sessionBill.status !== 'paid' &&
                  sessionBill.status !== 'closed' && (
                    <>
                      {staff?.role === 'owner' && (
                        <div className="p-3 rounded-xl border border-outline-variant space-y-2">
                          <p className="text-xs font-bold">
                            Owner Discount (Optional)
                          </p>
                          <div className="flex gap-2">
                            <select
                              value={discountType}
                              onChange={(e) =>
                                setDiscountType(
                                  e.target.value as 'percent' | 'flat',
                                )
                              }
                              className="h-10 px-2 rounded-lg border border-outline-variant text-xs"
                            >
                              <option value="percent">%</option>
                              <option value="flat">₹ Flat</option>
                            </select>
                            <input
                              type="number"
                              placeholder="Value"
                              value={discountValue}
                              onChange={(e) => setDiscountValue(e.target.value)}
                              className="flex-1 h-10 px-2.5 rounded-lg border border-outline-variant text-xs"
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Reason"
                            value={discountReason}
                            onChange={(e) => setDiscountReason(e.target.value)}
                            className="w-full h-10 px-2.5 rounded-lg border border-outline-variant text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleApplyOwnerDiscount()}
                            className="w-full min-h-[38px] rounded-lg border border-primary text-primary text-xs font-semibold"
                          >
                            Apply Discount
                          </button>
                        </div>
                      )}

                      <div className="p-3 rounded-xl border border-outline-variant space-y-2.5">
                        <p className="text-xs font-bold">
                          Record Counter Payment
                        </p>
                        <div className="grid grid-cols-4 gap-2">
                          {(['cash', 'upi', 'card', 'due'] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setPayMethod(m)}
                              className={`min-h-[40px] rounded-lg border text-xs font-bold uppercase ${
                                payMethod === m
                                  ? 'bg-on-surface text-on-primary border-on-surface'
                                  : 'border-outline-variant text-on-surface'
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          placeholder={
                            payMethod === 'due'
                              ? 'Customer Name / Note (for Due)'
                              : 'UPI / Card Reference (optional)'
                          }
                          value={payRef}
                          onChange={(e) => setPayRef(e.target.value)}
                          className="w-full h-10 px-2.5 rounded-lg border border-outline-variant text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleMarkPaid()}
                          className="w-full min-h-[44px] rounded-lg bg-secondary text-on-secondary text-xs font-semibold"
                        >
                          Mark Paid ({formatInr(sessionBill.balanceDue)})
                        </button>
                      </div>
                    </>
                  )}
              </div>
            )}

            {(staff?.role === 'owner' || staff?.role === 'manager') && (
              <button
                type="button"
                onClick={() => void handleCloseSession(true)}
                className="w-full min-h-[40px] rounded-lg bg-error text-on-error text-xs font-semibold hover:opacity-95"
              >
                Force Close Session (Override)
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
