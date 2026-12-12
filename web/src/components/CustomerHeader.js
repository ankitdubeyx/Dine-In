"use strict";
'use client';
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomerHeader = CustomerHeader;
const link_1 = __importDefault(require("next/link"));
function CustomerHeader({ slug, qrToken, title, subtitle, activeTab, backHref, }) {
    const base = `/r/${slug}/t/${qrToken}`;
    return (<header className="sticky top-0 z-40 w-full bg-surface-container-lowest border-b border-outline-variant/50 shadow-sm">
      <div className="flex justify-between items-center w-full px-4 h-16 max-w-4xl mx-auto gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {backHref ? (<link_1.default href={backHref} aria-label="Back" className="w-10 h-10 flex items-center justify-center rounded-xl text-on-surface hover:bg-surface-container transition-colors shrink-0">
              <span className="material-symbols-outlined">arrow_back</span>
            </link_1.default>) : (<link_1.default href={base} aria-label="Menu" className="w-10 h-10 flex items-center justify-center rounded-xl bg-primary-fixed text-primary shrink-0">
              <span className="material-symbols-outlined">restaurant_menu</span>
            </link_1.default>)}
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold tracking-tight text-on-surface truncate">
              {title}
            </h1>
            {subtitle && (<p className="text-xs text-on-surface-variant truncate">
                {subtitle}
              </p>)}
          </div>
        </div>

        <nav className="flex items-center gap-1 shrink-0">
          <link_1.default href={base} className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${activeTab === 'menu'
            ? 'bg-primary-fixed text-on-primary-fixed'
            : 'text-on-surface-variant hover:bg-surface-container'}`}>
            Menu
          </link_1.default>
          <link_1.default href={`${base}/orders`} className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${activeTab === 'orders'
            ? 'bg-primary-fixed text-on-primary-fixed'
            : 'text-on-surface-variant hover:bg-surface-container'}`}>
            Orders
          </link_1.default>
          <link_1.default href={`${base}/bill`} className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${activeTab === 'bill'
            ? 'bg-primary-fixed text-on-primary-fixed'
            : 'text-on-surface-variant hover:bg-surface-container'}`}>
            Bill
          </link_1.default>
        </nav>
      </div>
    </header>);
}
//# sourceMappingURL=CustomerHeader.js.map