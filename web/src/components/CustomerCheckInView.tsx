'use client';

import Link from 'next/link';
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
  const slug = initialSlug.trim() || 'mogal-mangalam';

  const [info, setInfo] = useState<RestaurantPublicInfo | null>(null);
  const [notFoundSlug, setNotFoundSlug] = useState(false);
  const [tableNumber, setTableNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<RestaurantPublicInfo>(`/r/${encodeURIComponent(slug)}/info`)
      .then((data) => {
        if (!active) return;
        setInfo(data);
        setNotFoundSlug(false);
      })
      .catch((err) => {
        if (!active) return;
        setInfo(null);
        if (err instanceof ApiError && err.status === 404) {
          setNotFoundSlug(true);
        }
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
            <div className="w-11 h-11 rounded-xl bg-white border border-outline-variant/60 p-0.5 overflow-hidden shrink-0">
              <img
                src={info?.logoUrl || '/logo.jpg'}
                alt={info?.name ?? 'Mogal Mangalam'}
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div>
              <span className="font-display text-lg font-bold text-on-surface tracking-tight block leading-tight">
                {info?.name ?? 'Mogal Mangalam'}
              </span>
              <span className="text-[11px] font-medium text-on-surface-variant">
                Table Dine-In Menu
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center px-4 py-8 max-w-md w-full mx-auto">
        <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm border border-outline-variant">
          <div className="mb-6 text-center space-y-3">
            <div className="w-24 h-24 mx-auto rounded-2xl bg-white p-1.5 border border-outline-variant/60 shadow-sm overflow-hidden">
              <img
                src={info?.logoUrl || '/logo.jpg'}
                alt={info?.name ?? 'Mogal Mangalam'}
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
            <h1 className="font-display text-2xl font-bold text-on-surface">
              Welcome to {info?.name ?? 'Mogal Mangalam'}
            </h1>
          </div>

          {notFoundSlug ? (
            <div className="space-y-4 text-center">
              <p className="text-xs font-medium text-error">
                This old restaurant URL (&ldquo;{slug}&rdquo;) is no longer active.
              </p>
              <Link
                href="/r/mogal-mangalam"
                className="w-full min-h-[52px] rounded-lg bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
              >
                Open Mogal Mangalam Check-In →
              </Link>
            </div>
          ) : (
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
          )}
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
