'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { StaffHeader } from '@/components/StaffHeader';
import { ApiError, apiDownloadBlob, apiFetch } from '@/lib/api';
import { formatInr, getStaffAuth } from '@/lib/storage';
import type {
  BillListItem,
  MenuCategory,
  ReportSummaryResponse,
  StaffProfile,
  TopItemRow,
} from '@/lib/types';

export default function AdminReportsPage() {
  const router = useRouter();
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [groupBy, setGroupBy] = useState<'day' | 'week' | 'month'>('day');
  const [summary, setSummary] = useState<ReportSummaryResponse | null>(null);
  const [topItems, setTopItems] = useState<TopItemRow[]>([]);
  const [menu, setMenu] = useState<MenuCategory[]>([]);
  const [stockSearch, setStockSearch] = useState('');
  const [bills, setBills] = useState<BillListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Owner verification modal state (for single transaction delete OR full hard reset)
  const [ownerAction, setOwnerAction] = useState<
    | { type: 'delete_bill'; bill: BillListItem }
    | { type: 'hard_reset' }
    | null
  >(null);
  const [ownerIdentifier, setOwnerIdentifier] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);

  const loadReports = useCallback(async () => {
    try {
      const [sum, top, fullMenu, billsList] = await Promise.all([
        apiFetch<ReportSummaryResponse>(`/reports/summary?groupBy=${groupBy}`, {
          useStaffAuth: true,
        }),
        apiFetch<TopItemRow[]>('/reports/top-items?limit=10', {
          useStaffAuth: true,
        }),
        apiFetch<MenuCategory[]>('/menu', { useStaffAuth: true }),
        apiFetch<BillListItem[]>('/bills', { useStaffAuth: true }),
      ]);
      setSummary(sum);
      setTopItems(top);
      setMenu(fullMenu);
      setBills(billsList);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/admin/login');
        return;
      }
      setError(
        err instanceof ApiError ? err.message : 'Failed to load reports',
      );
    }
  }, [groupBy, router]);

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
    void loadReports();
  }, [router, loadReports]);

  const handleExportCsv = async () => {
    const blob = await apiDownloadBlob('/reports/export.csv', {
      useStaffAuth: true,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'invoices-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleItemStock = async (itemId: string, nextAvailable: boolean) => {
    await apiFetch(`/menu/items/${itemId}/availability`, {
      method: 'PATCH',
      useStaffAuth: true,
      body: JSON.stringify({ isAvailable: nextAvailable }),
    });
    await loadReports();
  };

  const openOwnerModal = (
    action: { type: 'delete_bill'; bill: BillListItem } | { type: 'hard_reset' },
  ) => {
    setOwnerAction(action);
    setOwnerIdentifier(staff?.email ?? staff?.phone ?? '');
    setOwnerPassword('');
    setModalError(null);
  };

  const closeOwnerModal = () => {
    setOwnerAction(null);
    setOwnerPassword('');
    setModalError(null);
  };

  const handleConfirmOwnerAction = async (e: FormEvent) => {
    e.preventDefault();
    if (!ownerAction || !ownerIdentifier.trim() || !ownerPassword) {
      setModalError('Enter both Owner ID (email/mobile) and Password.');
      return;
    }

    setSubmittingAction(true);
    setModalError(null);
    setNotice(null);

    try {
      if (ownerAction.type === 'delete_bill') {
        await apiFetch(`/bills/${ownerAction.bill.id}/delete`, {
          method: 'POST',
          useStaffAuth: true,
          body: JSON.stringify({
            ownerIdentifier: ownerIdentifier.trim(),
            password: ownerPassword,
          }),
        });
        setNotice(
          `Deleted transaction ${ownerAction.bill.invoiceNumber ?? `Table ${ownerAction.bill.tableNumber}`}.`,
        );
      } else {
        const res = await apiFetch<{
          reset: boolean;
          deleted: { bills: number; orders: number; payments: number };
        }>('/bills/hard-reset', {
          method: 'POST',
          useStaffAuth: true,
          body: JSON.stringify({
            ownerIdentifier: ownerIdentifier.trim(),
            password: ownerPassword,
          }),
        });
        setNotice(
          `Hard reset complete: deleted ${res.deleted.bills} bills, ${res.deleted.orders} orders, ${res.deleted.payments} payments.`,
        );
      }

      closeOwnerModal();
      await loadReports();
    } catch (err) {
      setModalError(
        err instanceof ApiError
          ? err.message
          : 'Verification failed. Check Owner ID and password.',
      );
    } finally {
      setSubmittingAction(false);
    }
  };

  const isOwner = staff?.role === 'owner';

  const maxSeriesRevenue = Math.max(
    1,
    ...(summary?.series.map((s) => s.revenue) ?? [1]),
  );

  const totalPayments = summary
    ? Math.max(
        1,
        summary.paymentSplit.cash +
          summary.paymentSplit.upi +
          summary.paymentSplit.card +
          summary.paymentSplit.due,
      )
    : 1;

  const dueBills = bills.filter((b) =>
    b.payments.some((p) => p.method === 'due'),
  );

  return (
    <div className="min-h-screen bg-background">
      <StaffHeader activeRoute="admin-reports" staff={staff} />

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-on-surface">
              Performance Overview
            </h1>
            <p className="text-sm text-on-surface-variant">
              Sales, GST, payment split, top dishes, and instant stock controls
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['day', 'week', 'month'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupBy(g)}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold capitalize border ${
                  groupBy === g
                    ? 'bg-on-surface text-on-primary border-on-surface'
                    : 'bg-surface-container-lowest text-on-surface border-outline-variant'
                }`}
              >
                {g}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]">
                download
              </span>
              Export CSV
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-secondary-fixed text-on-secondary-fixed text-sm font-medium">
            {notice}
          </div>
        )}

        {summary && (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
              {[
                {
                  label: 'Total Revenue',
                  value: formatInr(summary.totalRevenue),
                },
                {
                  label: 'GST Collected',
                  value: formatInr(summary.totalTax),
                },
                {
                  label: 'Paid Bills',
                  value: String(summary.billsCount),
                },
                {
                  label: 'Due Amount',
                  value: formatInr(summary.paymentSplit.due),
                },
                {
                  label: 'Avg Order Value',
                  value: formatInr(summary.averageOrderValue),
                },
                {
                  label: 'Average Rating',
                  value:
                    summary.averageRating !== null
                      ? `${summary.averageRating} ★ (${summary.reviewsCount})`
                      : 'No reviews yet',
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/80 shadow-sm"
                >
                  <p className="text-xs font-semibold text-on-surface-variant">
                    {kpi.label}
                  </p>
                  <p className="font-display text-xl font-bold text-on-surface tabular-nums mt-1">
                    {kpi.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Sales Bar Chart */}
              <section className="lg:col-span-2 bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/80 shadow-sm space-y-4">
                <h2 className="font-display text-base font-bold text-on-surface">
                  Sales by {groupBy}
                </h2>
                {summary.series.length === 0 ? (
                  <p className="text-sm text-on-surface-variant py-8 text-center">
                    No paid invoices recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {summary.series.map((row) => {
                      const widthPct = Math.round(
                        (row.revenue / maxSeriesRevenue) * 100,
                      );
                      return (
                        <div key={row.period} className="space-y-1">
                          <div className="flex justify-between text-xs font-medium">
                            <span className="tabular-nums">{row.period}</span>
                            <span className="tabular-nums font-bold">
                              {formatInr(row.revenue)} ({row.billsCount} bills)
                            </span>
                          </div>
                          <div className="h-3 rounded-full bg-surface-container overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full"
                              style={{ width: `${Math.max(4, widthPct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Payment Split */}
              <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/80 shadow-sm space-y-4">
                <h2 className="font-display text-base font-bold text-on-surface">
                  Payment Method Split
                </h2>
                <div className="space-y-3">
                  {(
                    [
                      {
                        label: 'UPI',
                        val: summary.paymentSplit.upi,
                        color: 'bg-secondary',
                      },
                      {
                        label: 'Cash',
                        val: summary.paymentSplit.cash,
                        color: 'bg-primary',
                      },
                      {
                        label: 'Card',
                        val: summary.paymentSplit.card,
                        color: 'bg-[#4338CA]',
                      },
                      {
                        label: 'Due',
                        val: summary.paymentSplit.due,
                        color: 'bg-error',
                      },
                    ] as const
                  ).map((pm) => {
                    const pct = Math.round((pm.val / totalPayments) * 100);
                    return (
                      <div key={pm.label} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span>{pm.label}</span>
                          <span className="tabular-nums">
                            {formatInr(pm.val)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-surface-container overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pm.color}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </>
        )}

        {/* Top Selling Items & Menu Stock Toggle */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/80 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-on-surface">
              Top Selling Items
            </h2>
            {topItems.length === 0 ? (
              <p className="text-sm text-on-surface-variant">
                No sold items yet.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-on-surface-variant border-b border-outline-variant/50">
                    <th className="py-2">Dish</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/40">
                  {topItems.map((item) => (
                    <tr key={item.itemName}>
                      <td className="py-2 font-medium">{item.itemName}</td>
                      <td className="py-2 text-right tabular-nums">
                        {item.quantitySold}
                      </td>
                      <td className="py-2 text-right tabular-nums font-semibold">
                        {formatInr(item.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/80 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-on-surface">
              Instant Out-of-Stock Toggles
            </h2>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                search
              </span>
              <input
                type="search"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Search dish or category..."
                className="w-full h-10 pl-9 pr-3.5 rounded-xl border border-outline-variant bg-surface-container-lowest text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-outline-variant/40">
              {(() => {
                const q = stockSearch.trim().toLowerCase();
                const filtered = menu.flatMap((cat) =>
                  cat.items
                    .filter(
                      (item) =>
                        !q ||
                        item.name.toLowerCase().includes(q) ||
                        cat.name.toLowerCase().includes(q),
                    )
                    .map((item) => ({ catName: cat.name, item })),
                );
                if (filtered.length === 0) {
                  return (
                    <p className="text-xs text-on-surface-variant py-6 text-center">
                      No matching dishes found.
                    </p>
                  );
                }
                return filtered.map(({ catName, item }) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-on-surface">{item.name}</p>
                      <p className="text-xs text-on-surface-variant">
                        {catName} • {formatInr(item.price)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void toggleItemStock(item.id, !item.isAvailable)
                      }
                      className={`min-h-[36px] px-3 rounded-full text-xs font-semibold shrink-0 ${
                        item.isAvailable
                          ? 'bg-secondary-fixed text-on-secondary-fixed'
                          : 'bg-error-container text-on-error-container'
                      }`}
                    >
                      {item.isAvailable ? 'In Stock' : 'Out of Stock'}
                    </button>
                  </div>
                ));
              })()}
            </div>
          </section>
        </div>

        {/* Due Accounts Section */}
        <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/80 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-on-surface">
                Due Bills &amp; Credit Accounts
              </h2>
              <p className="text-xs text-on-surface-variant">
                Orders recorded as Due / pay-later at the counter ({dueBills.length} bills)
              </p>
            </div>
            <span className="px-3 py-1.5 rounded-full bg-error-container text-on-error-container text-xs font-bold tabular-nums">
              Total Due: {formatInr(summary?.paymentSplit.due ?? 0)}
            </span>
          </div>

          {dueBills.length === 0 ? (
            <p className="text-sm text-on-surface-variant py-4 text-center">
              No due bills recorded.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-on-surface-variant border-b border-outline-variant/60">
                    <th className="py-2 pr-3">Invoice #</th>
                    <th className="py-2 pr-3">Table</th>
                    <th className="py-2 pr-3">Customer / Note</th>
                    <th className="py-2 pr-3 text-right">Due Amount</th>
                    <th className="py-2 pr-3">Time</th>
                    {isOwner && <th className="py-2 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/40">
                  {dueBills.map((b) => {
                    const dueAmount = b.payments
                      .filter((p) => p.method === 'due')
                      .reduce((s, p) => s + p.amount, 0);
                    const dueNote = b.payments
                      .filter((p) => p.method === 'due' && p.reference)
                      .map((p) => p.reference)
                      .join(', ');
                    return (
                      <tr key={b.id}>
                        <td className="py-2.5 pr-3 font-mono text-xs">
                          {b.invoiceNumber ?? '—'}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold">
                          {b.tableNumber}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-on-surface-variant">
                          {dueNote || '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-error">
                          {formatInr(dueAmount)}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-on-surface-variant tabular-nums">
                          {new Date(b.paidAt ?? b.createdAt).toLocaleString(
                            'en-IN',
                          )}
                        </td>
                        {isOwner && (
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                openOwnerModal({ type: 'delete_bill', bill: b })
                              }
                              className="h-8 px-3 rounded-lg border border-error/40 text-xs font-semibold text-error hover:bg-error-container/50"
                            >
                              Delete
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Transactions History + Owner Delete / Hard Reset */}
        <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/80 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-on-surface">
                Transactions &amp; Bills ({bills.length})
              </h2>
              <p className="text-xs text-on-surface-variant">
                {isOwner
                  ? 'Owner verification (ID + Password) is required to delete individual transactions or hard reset all records.'
                  : 'Only the Owner account can delete transactions or perform a hard reset.'}
              </p>
            </div>
            {isOwner && (
              <button
                type="button"
                onClick={() => openOwnerModal({ type: 'hard_reset' })}
                className="min-h-[42px] px-4 rounded-xl bg-error hover:opacity-95 text-on-error text-xs font-semibold flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[18px]">
                  delete_forever
                </span>
                Hard Reset All Transactions
              </button>
            )}
          </div>

          {bills.length === 0 ? (
            <p className="text-sm text-on-surface-variant py-6 text-center">
              No transactions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-on-surface-variant border-b border-outline-variant/60">
                    <th className="py-2 pr-3">Invoice #</th>
                    <th className="py-2 pr-3">Table</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3 text-right">Total</th>
                    <th className="py-2 pr-3">Time</th>
                    {isOwner && <th className="py-2 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/40">
                  {bills.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs">
                        {b.invoiceNumber ?? '—'}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">
                        {b.tableNumber}
                      </td>
                      <td className="py-2.5 pr-3 capitalize">{b.status}</td>
                      <td className="py-2.5 pr-3 uppercase text-xs text-on-surface-variant">
                        {b.payments.length > 0
                          ? b.payments.map((p) => p.method).join(', ')
                          : '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">
                        {formatInr(b.total)}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-on-surface-variant tabular-nums">
                        {new Date(b.paidAt ?? b.createdAt).toLocaleString(
                          'en-IN',
                        )}
                      </td>
                      {isOwner && (
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              openOwnerModal({ type: 'delete_bill', bill: b })
                            }
                            className="h-8 px-3 rounded-lg border border-error/40 text-xs font-semibold text-error hover:bg-error-container/50"
                          >
                            Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Owner Credentials Verification Modal */}
      {ownerAction && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center px-4">
          <form
            onSubmit={handleConfirmOwnerAction}
            className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-error-container text-on-error-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined">shield_lock</span>
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-on-surface">
                  {ownerAction.type === 'hard_reset'
                    ? 'Hard Reset All Transactions'
                    : 'Delete Transaction'}
                </h3>
                <p className="text-xs text-on-surface-variant mt-1">
                  {ownerAction.type === 'hard_reset'
                    ? 'This permanently deletes ALL bills, payments, orders, table sessions, and reviews, and resets invoice numbering. Menu items and tables remain intact.'
                    : `Permanently delete ${ownerAction.bill.invoiceNumber ?? `Table ${ownerAction.bill.tableNumber}`} (${formatInr(ownerAction.bill.total)}) and its session orders?`}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Owner ID (Email or Mobile Number)
                </label>
                <input
                  type="text"
                  required
                  value={ownerIdentifier}
                  onChange={(e) => setOwnerIdentifier(e.target.value)}
                  placeholder="owner@mogalmangalam.in"
                  className="w-full h-11 px-3.5 rounded-lg border border-outline-variant text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Owner Password
                </label>
                <input
                  type="password"
                  required
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Enter owner password to confirm"
                  className="w-full h-11 px-3.5 rounded-lg border border-outline-variant text-sm"
                />
              </div>
            </div>

            {modalError && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-medium">
                {modalError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeOwnerModal}
                className="min-h-[42px] px-4 rounded-lg border border-outline-variant text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingAction}
                className="min-h-[42px] px-4 rounded-lg bg-error disabled:opacity-60 text-on-error text-xs font-semibold"
              >
                {submittingAction
                  ? 'Verifying...'
                  : ownerAction.type === 'hard_reset'
                    ? 'Confirm Hard Reset'
                    : 'Confirm Delete'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
