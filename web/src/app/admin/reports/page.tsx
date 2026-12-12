'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { StaffHeader } from '@/components/StaffHeader';
import { ApiError, apiDownloadBlob, apiFetch } from '@/lib/api';
import { formatInr, getStaffAuth } from '@/lib/storage';
import type {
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
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    try {
      const [sum, top, fullMenu] = await Promise.all([
        apiFetch<ReportSummaryResponse>(`/reports/summary?groupBy=${groupBy}`, {
          useStaffAuth: true,
        }),
        apiFetch<TopItemRow[]>('/reports/top-items?limit=10', {
          useStaffAuth: true,
        }),
        apiFetch<MenuCategory[]>('/menu', { useStaffAuth: true }),
      ]);
      setSummary(sum);
      setTopItems(top);
      setMenu(fullMenu);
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

  const maxSeriesRevenue = Math.max(
    1,
    ...(summary?.series.map((s) => s.revenue) ?? [1]),
  );

  const totalPayments = summary
    ? Math.max(
        1,
        summary.paymentSplit.cash +
          summary.paymentSplit.upi +
          summary.paymentSplit.card,
      )
    : 1;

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

        {summary && (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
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
            <div className="max-h-72 overflow-y-auto divide-y divide-outline-variant/40">
              {menu.flatMap((cat) =>
                cat.items.map((item) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-on-surface">{item.name}</p>
                      <p className="text-xs text-on-surface-variant">
                        {cat.name} • {formatInr(item.price)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void toggleItemStock(item.id, !item.isAvailable)
                      }
                      className={`min-h-[36px] px-3 rounded-full text-xs font-semibold ${
                        item.isAvailable
                          ? 'bg-secondary-fixed text-on-secondary-fixed'
                          : 'bg-error-container text-on-error-container'
                      }`}
                    >
                      {item.isAvailable ? 'In Stock' : 'Out of Stock'}
                    </button>
                  </div>
                )),
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
