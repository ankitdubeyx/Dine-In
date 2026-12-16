'use client';

import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { StaffHeader } from '@/components/StaffHeader';
import { ApiError, apiDownloadBlob, apiFetch } from '@/lib/api';
import { getStaffAuth } from '@/lib/storage';
import type { StaffProfile, TableRecord } from '@/lib/types';

export default function AdminTablesQrPage() {
  const router = useRouter();
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [slug, setSlug] = useState('mogal-mangalam');
  const [tables, setTables] = useState<TableRecord[]>([]);
  const [qrPreviews, setQrPreviews] = useState<Record<string, string>>({});
  const [universalQr, setUniversalQr] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newNumber, setNewNumber] = useState('');
  const [newName, setNewName] = useState('');
  const [newCapacity, setNewCapacity] = useState('4');

  const loadTables = useCallback(async () => {
    try {
      const [tbls, rest] = await Promise.all([
        apiFetch<TableRecord[]>('/tables', { useStaffAuth: true }),
        apiFetch<{ slug: string }>('/restaurant', { useStaffAuth: true }),
      ]);
      setTables(tbls);
      setSlug(rest.slug);

      const origin =
        typeof window !== 'undefined' ? window.location.origin : '';
      const universalUrl = `${origin}/r/${rest.slug}`;
      setUniversalQr(await QRCode.toDataURL(universalUrl, { width: 180 }));

      const previews: Record<string, string> = {};
      for (const t of tbls) {
        const localTableUrl = `${origin}/r/${rest.slug}/t/${t.qrToken}`;
        previews[t.id] = await QRCode.toDataURL(localTableUrl, { width: 180 });
      }
      setQrPreviews(previews);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/admin/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Failed to load tables');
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
  }, [router, loadTables]);

  const handleCreateTable = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/tables', {
        method: 'POST',
        useStaffAuth: true,
        body: JSON.stringify({
          number: newNumber.trim(),
          name: newName.trim() || undefined,
          capacity: Number(newCapacity) || 4,
        }),
      });
      setShowAddModal(false);
      setNewNumber('');
      setNewName('');
      setNewCapacity('4');
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Create table failed');
    }
  };

  const handleRegenerate = async (tableId: string) => {
    await apiFetch(`/tables/${tableId}/regenerate-qr`, {
      method: 'POST',
      useStaffAuth: true,
    });
    await loadTables();
  };

  const handleDownload = async (
    path: string,
    filename: string,
  ) => {
    const blob = await apiDownloadBlob(path, { useStaffAuth: true });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-background">
      <StaffHeader activeRoute="admin-tables" staff={staff} />

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-on-surface">
              Tables &amp; QR Codes
            </h1>
            <p className="text-sm text-on-surface-variant">
              Manage dining tables, unguessable QR tokens, and printable A4 sheets
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                void handleDownload(
                  '/tables/qr-sheet',
                  `${slug}-tables-qr-sheet.pdf`,
                )
              }
              className="min-h-[44px] px-4 rounded-xl border border-outline-variant bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]">
                print
              </span>
              Printable A4 QR Sheet
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="min-h-[44px] px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              Add Table
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
            {error}
          </div>
        )}

        {/* Universal Restaurant QR Card */}
        <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/80 shadow-sm flex flex-col sm:flex-row items-center gap-5">
          {universalQr && (
            <img
              src={universalQr}
              alt="Universal Restaurant QR"
              className="w-28 h-28 rounded-xl border border-outline-variant p-1 bg-white shrink-0"
            />
          )}
          <div className="space-y-1 text-center sm:text-left">
            <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-semibold">
              Universal Check-In QR
            </span>
            <h2 className="font-display text-lg font-bold text-on-surface">
              Universal Restaurant QR Code
            </h2>
            <p className="text-xs text-on-surface-variant">
              Guests scanning <code className="font-mono">/r/{slug}</code> can
              enter their table number directly as a backup to table-specific QRs.
            </p>
          </div>
        </section>

        {/* Dining Room Tables */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tables.map((table) => (
            <article
              key={table.id}
              className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/80 shadow-sm space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-on-surface">
                    Table {table.number}
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    {table.name ?? 'Dining Room'} • {table.capacity} seats
                  </p>
                </div>
                {qrPreviews[table.id] && (
                  <img
                    src={qrPreviews[table.id]}
                    alt={`QR Table ${table.number}`}
                    className="w-20 h-20 rounded-lg border border-outline-variant/60 bg-white p-1"
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleDownload(
                      `/tables/${table.id}/qr?format=png`,
                      `table-${table.number}-qr.png`,
                    )
                  }
                  className="min-h-[40px] px-2 rounded-lg border border-outline-variant text-xs font-semibold hover:bg-surface-container"
                >
                  PNG
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleDownload(
                      `/tables/${table.id}/qr?format=pdf`,
                      `table-${table.number}-standee.pdf`,
                    )
                  }
                  className="min-h-[40px] px-2 rounded-lg border border-outline-variant text-xs font-semibold hover:bg-surface-container"
                >
                  PDF Standee
                </button>
                <button
                  type="button"
                  onClick={() => void handleRegenerate(table.id)}
                  className="min-h-[40px] px-2 rounded-lg border border-outline-variant text-xs font-semibold text-primary hover:bg-primary-fixed/40"
                >
                  Regenerate
                </button>
              </div>
            </article>
          ))}
        </div>
      </main>

      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <form
            onSubmit={handleCreateTable}
            className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant space-y-4"
          >
            <h3 className="font-display text-lg font-bold">Add New Table</h3>
            <div className="space-y-3">
              <input
                type="text"
                required
                placeholder="Table Number (e.g. T11)"
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm"
              />
              <input
                type="text"
                placeholder="Area / Name (e.g. Rooftop)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm"
              />
              <input
                type="number"
                min={1}
                max={50}
                placeholder="Capacity"
                value={newCapacity}
                onChange={(e) => setNewCapacity(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[40px] px-4 rounded-lg border border-outline-variant text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold"
              >
                Save Table
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
