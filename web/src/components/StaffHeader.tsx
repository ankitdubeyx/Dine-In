'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { clearStaffAuth, getLoginPathForRole, getStaffAuth } from '@/lib/storage';
import type { StaffProfile } from '@/lib/types';

interface StaffHeaderProps {
  activeRoute:
    | 'tables'
    | 'orders'
    | 'admin-menu'
    | 'admin-tables'
    | 'admin-reports';
  staff: StaffProfile | null;
  isOpen?: boolean;
  acceptingOrders?: boolean;
  onToggleOpen?: () => void;
  onToggleAccepting?: () => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
}

export function StaffHeader({
  activeRoute,
  staff,
  isOpen,
  acceptingOrders,
  onToggleOpen,
  onToggleAccepting,
  soundEnabled,
  onToggleSound,
}: StaffHeaderProps) {
  const router = useRouter();
  const isOwnerOrManager =
    staff?.role === 'owner' || staff?.role === 'manager';

  const handleLogout = async () => {
    const auth = getStaffAuth();
    if (auth?.refreshToken) {
      await apiFetch('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: auth.refreshToken }),
      }).catch(() => undefined);
    }
    const role = auth?.staff.role ?? staff?.role;
    clearStaffAuth();
    router.push(getLoginPathForRole(role));
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-surface-container-lowest border-b border-outline-variant/60 shadow-sm no-print">
      <div className="max-w-7xl mx-auto px-4 md:px-6 min-h-16 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white border border-outline-variant/60 p-0.5 overflow-hidden flex items-center justify-center shrink-0">
            <img
              src="/logo.jpg"
              alt="Mogal Mangalam"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <div>
            <p className="font-display text-base font-bold text-on-surface leading-tight">
              Mogal Mangalam {isOwnerOrManager ? '• Admin' : '• Floor Staff'}
            </p>
            <p className="text-xs text-on-surface-variant">
              {staff ? `${staff.name} • ${staff.role.toUpperCase()}` : 'Loading...'}
            </p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5">
          {staff?.role !== 'kitchen' && (
            <Link
              href="/staff/tables"
              className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${
                activeRoute === 'tables'
                  ? 'bg-primary-fixed text-on-primary-fixed'
                  : 'text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              Tables &amp; POS
            </Link>
          )}
          <Link
            href="/staff/orders"
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${
              activeRoute === 'orders'
                ? 'bg-primary-fixed text-on-primary-fixed'
                : 'text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            Kitchen &amp; Orders
          </Link>
          {isOwnerOrManager && (
            <>
              <Link
                href="/admin/menu"
                className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${
                  activeRoute === 'admin-menu'
                    ? 'bg-primary-fixed text-on-primary-fixed'
                    : 'text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                Menu &amp; Prices
              </Link>
              <Link
                href="/admin/tables"
                className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${
                  activeRoute === 'admin-tables'
                    ? 'bg-primary-fixed text-on-primary-fixed'
                    : 'text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                QR Sheets
              </Link>
              <Link
                href="/admin/reports"
                className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${
                  activeRoute === 'admin-reports'
                    ? 'bg-primary-fixed text-on-primary-fixed'
                    : 'text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                Reports &amp; Stock
              </Link>
              <Link
                href="/kitchen"
                className="px-3 py-2 rounded-lg text-xs font-semibold text-primary border border-primary/25 hover:bg-primary-fixed/40 transition-colors"
                title="Open clean full-screen Kitchen Display"
              >
                KDS Screen ↗
              </Link>
            </>
          )}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          {typeof isOpen === 'boolean' && onToggleOpen && isOwnerOrManager && (
            <button
              type="button"
              onClick={onToggleOpen}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                isOpen
                  ? 'bg-secondary-fixed text-on-secondary-fixed border-secondary/30'
                  : 'bg-error-container text-on-error-container border-error/30'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                {isOpen ? 'toggle_on' : 'toggle_off'}
              </span>
              {isOpen ? 'Restaurant Open' : 'Closed'}
            </button>
          )}

          {typeof acceptingOrders === 'boolean' &&
            onToggleAccepting &&
            isOwnerOrManager && (
              <button
                type="button"
                onClick={onToggleAccepting}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                  acceptingOrders
                    ? 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container'
                    : 'bg-[#FEF3C7] text-[#D97706] border-[#D97706]/30'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">
                  {acceptingOrders ? 'pause_circle' : 'play_circle'}
                </span>
                {acceptingOrders ? 'Pause Orders' : 'Orders Paused'}
              </button>
            )}

          {typeof soundEnabled === 'boolean' && onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                soundEnabled
                  ? 'bg-primary-fixed text-on-primary-fixed border-primary/30'
                  : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                {soundEnabled ? 'volume_up' : 'volume_off'}
              </span>
              {soundEnabled ? 'Sound On' : 'Muted'}
            </button>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[40px] px-3 rounded-lg text-xs font-semibold border border-outline-variant text-on-surface-variant hover:bg-surface-container"
          >
            Sign Out
          </button>
        </div>
      </div>
    </header>
  );
}
