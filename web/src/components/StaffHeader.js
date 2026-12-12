"use strict";
'use client';
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StaffHeader = StaffHeader;
const link_1 = __importDefault(require("next/link"));
const navigation_1 = require("next/navigation");
const api_1 = require("@/lib/api");
const storage_1 = require("@/lib/storage");
function StaffHeader({ activeRoute, staff, isOpen, acceptingOrders, onToggleOpen, onToggleAccepting, soundEnabled, onToggleSound, }) {
    const router = (0, navigation_1.useRouter)();
    const isOwnerOrManager = staff?.role === 'owner' || staff?.role === 'manager';
    const handleLogout = async () => {
        const auth = (0, storage_1.getStaffAuth)();
        if (auth?.refreshToken) {
            await (0, api_1.apiFetch)('/auth/logout', {
                method: 'POST',
                body: JSON.stringify({ refreshToken: auth.refreshToken }),
            }).catch(() => undefined);
        }
        (0, storage_1.clearStaffAuth)();
        router.push('/staff/login');
    };
    return (<header className="sticky top-0 z-40 w-full bg-surface-container-lowest border-b border-outline-variant/60 shadow-sm no-print">
      <div className="max-w-7xl mx-auto px-4 md:px-6 min-h-16 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-fixed flex items-center justify-center text-primary">
            <span className="material-symbols-outlined">restaurant_menu</span>
          </div>
          <div>
            <p className="font-display text-base font-bold text-on-surface leading-tight">
              Staff &amp; Kitchen Portal
            </p>
            <p className="text-xs text-on-surface-variant">
              {staff ? `${staff.name} • ${staff.role.toUpperCase()}` : 'Loading...'}
            </p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5">
          <link_1.default href="/staff/tables" className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${activeRoute === 'tables'
            ? 'bg-primary-fixed text-on-primary-fixed'
            : 'text-on-surface-variant hover:bg-surface-container'}`}>
            Tables
          </link_1.default>
          <link_1.default href="/staff/orders" className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${activeRoute === 'orders'
            ? 'bg-primary-fixed text-on-primary-fixed'
            : 'text-on-surface-variant hover:bg-surface-container'}`}>
            Orders KDS
          </link_1.default>
          {isOwnerOrManager && (<>
              <link_1.default href="/admin/tables" className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${activeRoute === 'admin-tables'
                ? 'bg-primary-fixed text-on-primary-fixed'
                : 'text-on-surface-variant hover:bg-surface-container'}`}>
                Admin QR
              </link_1.default>
              <link_1.default href="/admin/reports" className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${activeRoute === 'admin-reports'
                ? 'bg-primary-fixed text-on-primary-fixed'
                : 'text-on-surface-variant hover:bg-surface-container'}`}>
                Reports
              </link_1.default>
            </>)}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          {typeof isOpen === 'boolean' && onToggleOpen && isOwnerOrManager && (<button type="button" onClick={onToggleOpen} className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${isOpen
                ? 'bg-secondary-fixed text-on-secondary-fixed border-secondary/30'
                : 'bg-error-container text-on-error-container border-error/30'}`}>
              <span className="material-symbols-outlined text-[18px]">
                {isOpen ? 'toggle_on' : 'toggle_off'}
              </span>
              {isOpen ? 'Restaurant Open' : 'Closed'}
            </button>)}

          {typeof acceptingOrders === 'boolean' &&
            onToggleAccepting &&
            isOwnerOrManager && (<button type="button" onClick={onToggleAccepting} className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${acceptingOrders
                ? 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container'
                : 'bg-[#FEF3C7] text-[#D97706] border-[#D97706]/30'}`}>
                <span className="material-symbols-outlined text-[18px]">
                  {acceptingOrders ? 'pause_circle' : 'play_circle'}
                </span>
                {acceptingOrders ? 'Pause Orders' : 'Orders Paused'}
              </button>)}

          {typeof soundEnabled === 'boolean' && onToggleSound && (<button type="button" onClick={onToggleSound} className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${soundEnabled
                ? 'bg-primary-fixed text-on-primary-fixed border-primary/30'
                : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant'}`}>
              <span className="material-symbols-outlined text-[18px]">
                {soundEnabled ? 'volume_up' : 'volume_off'}
              </span>
              {soundEnabled ? 'Sound On' : 'Muted'}
            </button>)}

          <button type="button" onClick={handleLogout} className="min-h-[40px] px-3 rounded-lg text-xs font-semibold border border-outline-variant text-on-surface-variant hover:bg-surface-container">
            Sign Out
          </button>
        </div>
      </div>
    </header>);
}
//# sourceMappingURL=StaffHeader.js.map