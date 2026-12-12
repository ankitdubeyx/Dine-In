'use client';

import { useParams, useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import type { RestaurantPublicInfo } from '@/lib/types';

const QUICK_TABLES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];

export default function CustomerTableEntryPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params.slug;

  const [info, setInfo] = useState<RestaurantPublicInfo | null>(null);
  const [tableNumber, setTableNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiFetch<RestaurantPublicInfo>(`/r/${slug}/info`)
      .then(setInfo)
      .catch(() => setInfo(null));
  }, [slug]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = tableNumber.trim();
    if (!cleaned) {
      setError('Please enter your table number to continue.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ qrToken: string }>(
        `/r/${slug}/resolve-table`,
        {
          method: 'POST',
          body: JSON.stringify({ tableNumber: cleaned }),
        },
      );
      router.push(`/r/${slug}/t/${res.qrToken}`);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not find that table number. Please check your table tent.',
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="bg-surface-container-lowest shadow-sm sticky top-0 z-30">
        <div className="flex justify-between items-center w-full px-4 h-16 max-w-md mx-auto">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-fixed flex items-center justify-center text-primary">
              <span className="material-symbols-outlined">restaurant_menu</span>
            </div>
            <span className="font-display text-lg font-bold text-on-surface tracking-tight">
              {info?.name ?? 'Restaurant Menu'}
            </span>
          </div>
          <span className="text-xs font-semibold text-on-surface-variant bg-surface-container-low px-3 py-1.5 rounded-full">
            Dine-In QR
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center px-4 py-8 max-w-md w-full mx-auto">
        <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm border border-outline-variant">
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-xs font-semibold mb-3">
              <span className="material-symbols-outlined text-[16px]">
                table_restaurant
              </span>
              <span>Table Check-In</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-on-surface mb-1.5">
              Welcome{info?.name ? ` to ${info.name}` : ''}
            </h1>
            <p className="text-sm text-on-surface-variant">
              Enter your table number to view the menu and place orders.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6" noValidate>
            <div>
              <label
                htmlFor="table-number"
                className="block text-sm font-semibold text-on-surface mb-2"
              >
                Table Number
              </label>
              <input
                id="table-number"
                type="text"
                value={tableNumber}
                onChange={(e) => {
                  setTableNumber(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. 4 or T4"
                className="w-full h-16 px-4 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-display text-2xl font-bold tabular-nums placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {error && <p className="mt-2 text-xs text-error">{error}</p>}
            </div>

            <div>
              <span className="block text-xs font-semibold text-on-surface-variant mb-2.5">
                Quick select table
              </span>
              <div className="grid grid-cols-5 gap-2">
                {QUICK_TABLES.map((num) => {
                  const active =
                    tableNumber.trim().toUpperCase() === num ||
                    tableNumber.trim().toUpperCase() === `T${num}`;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => {
                        setTableNumber(num);
                        setError(null);
                      }}
                      className={`min-h-[48px] rounded-full border text-sm font-semibold tabular-nums transition-all ${
                        active
                          ? 'bg-on-surface text-on-primary border-on-surface'
                          : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[52px] rounded-lg bg-primary hover:bg-primary-container disabled:opacity-60 text-on-primary font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <span>
                {submitting ? 'Opening Table Menu...' : 'Continue to Menu →'}
              </span>
            </button>
          </form>
        </div>

        <div className="mt-5 flex items-start gap-2.5 px-2 text-on-surface-variant">
          <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">
            info
          </span>
          <p className="text-xs">
            Find your table number on the table tent or ask a staff member.
            {info?.fssaiNumber ? ` FSSAI: ${info.fssaiNumber}` : ''}
          </p>
        </div>
      </main>
    </div>
  );
}
