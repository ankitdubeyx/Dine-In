'use client';

import Link from 'next/link';

interface CustomerHeaderProps {
  slug: string;
  qrToken: string;
  title: string;
  subtitle?: string;
  activeTab?: 'menu' | 'orders' | 'bill' | 'review';
  backHref?: string;
}

export function CustomerHeader({
  slug,
  qrToken,
  title,
  subtitle,
  activeTab,
  backHref,
}: CustomerHeaderProps) {
  const base = `/r/${slug}/t/${qrToken}`;

  return (
    <header className="sticky top-0 z-40 w-full bg-surface-container-lowest border-b border-outline-variant/50 shadow-sm">
      <div className="flex justify-between items-center w-full px-4 h-16 max-w-4xl mx-auto gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {backHref ? (
            <Link
              href={backHref}
              aria-label="Back"
              className="w-10 h-10 flex items-center justify-center rounded-xl text-on-surface hover:bg-surface-container transition-colors shrink-0"
            >
              <span className="material-symbols-outlined">arrow_back</span>
            </Link>
          ) : (
            <Link
              href={base}
              aria-label="Menu"
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-outline-variant/60 p-0.5 overflow-hidden shrink-0"
            >
              <img
                src="/logo.jpg"
                alt="Mogal Mangalam"
                className="w-full h-full object-contain rounded-lg"
              />
            </Link>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold tracking-tight text-on-surface truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs text-on-surface-variant truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <nav className="flex items-center gap-1 shrink-0">
          <Link
            href={base}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'menu'
                ? 'bg-primary-fixed text-on-primary-fixed'
                : 'text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            Menu
          </Link>
          <Link
            href={`${base}/orders`}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'orders'
                ? 'bg-primary-fixed text-on-primary-fixed'
                : 'text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            Orders
          </Link>
          <Link
            href={`${base}/bill`}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'bill'
                ? 'bg-primary-fixed text-on-primary-fixed'
                : 'text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            Bill
          </Link>
        </nav>
      </div>
    </header>
  );
}
