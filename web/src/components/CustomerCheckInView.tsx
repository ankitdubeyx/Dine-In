'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import type { RestaurantPublicInfo } from '@/lib/types';

const QUICK_TABLES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];

interface CustomerCheckInViewProps {
  initialSlug: string;
}

export function CustomerCheckInView({ initialSlug }: CustomerCheckInViewProps) {
  const router = useRouter();
  const slug = initialSlug.trim() || 'spice-garden';

  const [info, setInfo] = useState<RestaurantPublicInfo | null>(null);
  const [tableNumber, setTableNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<RestaurantPublicInfo>(`/r/${encodeURIComponent(slug)}/info`)
      .then((data) => {
        if (active) setInfo(data);
      })
      .catch(() => {
        if (active) setInfo(null);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = tableNumber.trim();
    if (!cleaned) {
      setError('Please select a table number to continue.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ qrToken: string }>(
        `/r/${encodeURIComponent(slug)}/resolve-table`,
        {
          method: 'POST',
          body: JSON.stringify({ tableNumber: cleaned }),
        },
      );
      router.push(`/r/${encodeURIComponent(slug)}/t/${res.qrToken}`);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reach the restaurant server. Make sure the backend is running on port 3000.',
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="bg-surface-container-lowest shadow-sm sticky top-0 z-30">
        <div className="flex items-center w-full px-4 h-16 max-w-md mx-auto">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-fixed flex items-center justify-center text-primary">
              <span className="material-symbols-outlined">restaurant_menu</span>
            </div>
            <span className="font-display text-lg font-bold text-on-surface tracking-tight">
              {info?.name ?? 'Dine-In Menu'}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center px-4 py-8 max-w-md w-full mx-auto">
        <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm border border-outline-variant">
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-xs font-semibold mb-3">
              <span className="material-symbols-outlined text-[16px]">
                qr_code_scanner
              </span>
              <span>Customer Table Check-In</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-on-surface">
              Welcome{info?.name ? ` to ${info.name}` : ''}
            </h1>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div>
              <span className="block text-xs font-semibold text-on-surface-variant mb-2.5">
                Quick select table
              </span>
              <div className="grid grid-cols-5 gap-2">
                {QUICK_TABLES.map((num) => {
                  const active = tableNumber === num;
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
              {error && <p className="mt-3 text-xs font-medium text-error">{error}</p>}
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
            Find your table number on the table tent or scan your table QR code.
            {info?.fssaiNumber ? ` FSSAI: ${info.fssaiNumber}` : ''}
          </p>
        </div>
      </main>
    </div>
  );
}
