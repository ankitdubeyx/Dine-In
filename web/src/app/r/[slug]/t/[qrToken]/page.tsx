'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { CustomerHeader } from '@/components/CustomerHeader';
import { ItemCustomizationSheet } from '@/components/ItemCustomizationSheet';
import { VegBadge } from '@/components/VegBadge';
import { ApiError, apiFetch } from '@/lib/api';
import {
  formatInr,
  getCart,
  saveCart,
  saveCustomerSession,
} from '@/lib/storage';
import type {
  CartItem,
  MenuItem,
  PublicMenuResponse,
  QrScanResponse,
  VegTag,
} from '@/lib/types';

export default function CustomerMenuPage() {
  const params = useParams<{ slug: string; qrToken: string }>();
  const { slug, qrToken } = params;

  const [scanData, setScanData] = useState<QrScanResponse | null>(null);
  const [menuData, setMenuData] = useState<PublicMenuResponse | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dietFilter, setDietFilter] = useState<'all' | VegTag>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [collapsedCategories, setCollapsedCategories] = useState<
    Record<string, boolean>
  >({});
  const [showWelcome, setShowWelcome] = useState(false);
  const [welcomeFading, setWelcomeFading] = useState(false);

  useEffect(() => {
    if (!scanData) return;
    const storageKey = `mm_welcome_${slug}_${qrToken}`;
    if (typeof window !== 'undefined' && window.sessionStorage.getItem(storageKey)) {
      return;
    }
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(storageKey, '1');
    }
    setShowWelcome(true);
    const fadeTimer = window.setTimeout(() => setWelcomeFading(true), 2000);
    const hideTimer = window.setTimeout(() => setShowWelcome(false), 2500);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [scanData, slug, qrToken]);

  const dismissWelcome = () => {
    setWelcomeFading(true);
    window.setTimeout(() => setShowWelcome(false), 300);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      apiFetch<QrScanResponse>(`/r/${slug}/t/${qrToken}`),
      apiFetch<PublicMenuResponse>(`/r/${slug}/menu`),
    ])
      .then(([scan, menu]) => {
        if (!active) return;
        setScanData(scan);
        setMenuData(menu);
        if (scan.session) {
          saveCustomerSession({
            sessionId: scan.session.id,
            sessionToken: scan.session.sessionToken,
            tableId: scan.table.id,
            tableNumber: scan.table.number,
            restaurantId: scan.restaurant.id,
            restaurantName: scan.restaurant.name,
            slug,
            qrToken,
          });
        }
        setCart(getCart(slug, qrToken));
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Failed to load table menu. Please rescan the QR code.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, qrToken]);

  const updateCart = (next: CartItem[]) => {
    setCart(next);
    saveCart(slug, qrToken, next);
  };

  const handleSaveCustomItem = (newItem: CartItem) => {
    const existingIdx = cart.findIndex((c) => c.cartKey === newItem.cartKey);
    if (existingIdx >= 0) {
      const updated = [...cart];
      updated[existingIdx] = {
        ...updated[existingIdx],
        quantity: updated[existingIdx].quantity + newItem.quantity,
      };
      updateCart(updated);
    } else {
      updateCart([...cart, newItem]);
    }
    setCustomizingItem(null);
  };

  const handleQuickAdd = (item: MenuItem) => {
    const needsSheet =
      item.variants.length > 0 ||
      item.addons.length > 0 ||
      item.supportsSpiceLevel;
    if (needsSheet) {
      setCustomizingItem(item);
      return;
    }

    const cartKey = `${item.id}::::`;
    const existing = cart.find((c) => c.cartKey === cartKey);
    if (existing) {
      updateCart(
        cart.map((c) =>
          c.cartKey === cartKey ? { ...c, quantity: c.quantity + 1 } : c,
        ),
      );
    } else {
      updateCart([
        ...cart,
        {
          cartKey,
          menuItemId: item.id,
          itemName: item.name,
          vegTag: item.vegTag,
          basePrice: item.price,
          addonIds: [],
          addonNames: [],
          unitPrice: item.price,
          quantity: 1,
        },
      ]);
    }
  };

  const getItemQuantityInCart = (menuItemId: string) =>
    cart
      .filter((c) => c.menuItemId === menuItemId)
      .reduce((sum, c) => sum + c.quantity, 0);

  const decrementSimpleItem = (menuItemId: string) => {
    const idx = cart.findLastIndex((c) => c.menuItemId === menuItemId);
    if (idx < 0) return;
    const target = cart[idx];
    if (target.quantity <= 1) {
      updateCart(cart.filter((_, i) => i !== idx));
    } else {
      updateCart(
        cart.map((c, i) => (i === idx ? { ...c, quantity: c.quantity - 1 } : c)),
      );
    }
  };

  const filteredCategories = useMemo(() => {
    if (!menuData) return [];
    const q = searchQuery.trim().toLowerCase();

    return menuData.categories
      .map((cat) => ({
        ...cat,
        items: cat.items.filter((item) => {
          if (dietFilter !== 'all' && item.vegTag !== dietFilter) {
            return false;
          }
          if (
            q &&
            !item.name.toLowerCase().includes(q) &&
            !(item.description ?? '').toLowerCase().includes(q)
          ) {
            return false;
          }
          return true;
        }),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [menuData, dietFilter, searchQuery]);

  const totalCartItems = cart.reduce((sum, c) => sum + c.quantity, 0);
  const totalCartAmount = cart.reduce(
    (sum, c) => sum + c.unitPrice * c.quantity,
    0,
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-sm font-medium text-on-surface-variant">
          Loading table menu...
        </p>
      </div>
    );
  }

  if (error || !scanData || !menuData) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 bg-background">
        <div className="max-w-md w-full bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant text-center space-y-4">
          <span className="material-symbols-outlined text-[40px] text-error">
            qr_code_2
          </span>
          <h1 className="font-display text-xl font-bold text-on-surface">
            Table QR Unavailable
          </h1>
          <p className="text-sm text-on-surface-variant">{error}</p>
          <Link
            href={`/r/${slug}`}
            className="inline-flex min-h-[48px] px-5 rounded-lg bg-primary text-on-primary font-semibold text-sm items-center justify-center"
          >
            Enter Table Number Manually
          </Link>
        </div>
      </div>
    );
  }

  const canOrder = scanData.session?.canOrder ?? false;

  return (
    <div className="min-h-screen bg-background pb-28">
      {showWelcome && (
        <div
          className={`fixed inset-0 z-50 bg-background/95 backdrop-blur-sm flex items-center justify-center p-6 transition-opacity duration-500 ${
            welcomeFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label={`Welcome to ${scanData.restaurant.name}`}
        >
          <div className="max-w-sm w-full bg-surface border border-outline/30 rounded-3xl p-8 text-center shadow-xl space-y-5">
            <img
              src="/logo.jpg"
              alt={scanData.restaurant.name}
              className="w-24 h-24 rounded-2xl object-cover mx-auto border border-outline/20 shadow-sm"
            />
            <div className="space-y-2">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-primary-fixed text-on-primary-fixed">
                Table {scanData.table.number}
              </span>
              <h2 className="text-2xl font-bold text-on-surface tracking-tight">
                Welcome to {scanData.restaurant.name}
              </h2>
              <p className="text-sm text-on-surface-variant">
                Please select your order
              </p>
            </div>
            <button
              type="button"
              onClick={dismissWelcome}
              className="w-full py-3 px-5 rounded-xl bg-primary text-on-primary font-semibold text-sm hover:opacity-95 transition-opacity cursor-pointer"
            >
              View Menu →
            </button>
          </div>
        </div>
      )}

      <CustomerHeader
        slug={slug}
        qrToken={qrToken}
        title={scanData.restaurant.name}
        subtitle={`Table ${scanData.table.number}${scanData.table.name ? ` • ${scanData.table.name}` : ''}`}
        activeTab="menu"
      />

      <main className="max-w-4xl mx-auto px-4 pt-4 space-y-4">
        {!scanData.session && (
          <div className="rounded-xl p-4 bg-primary-fixed text-on-primary-fixed border border-primary/20 flex items-center gap-3">
            <span className="material-symbols-outlined text-primary">
              support_agent
            </span>
            <p className="text-sm font-medium">
              {scanData.message ??
                'Please ask a staff member to open your table before ordering.'}
            </p>
          </div>
        )}

        {scanData.session && !canOrder && (
          <div className="rounded-xl p-4 bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined">info</span>
              <p className="text-sm font-medium">
                {scanData.session.status === 'paid'
                  ? 'This session is already paid. You can view your bill or leave a review.'
                  : scanData.session.status === 'bill_requested'
                    ? 'Bill requested. Please settle at the counter.'
                    : !scanData.restaurant.isOpen
                      ? 'Restaurant is currently closed.'
                      : !scanData.restaurant.acceptingOrders
                        ? 'Restaurant is temporarily paused for new orders.'
                        : !scanData.restaurant.currentlyWithinTimings
                          ? 'Restaurant is currently outside operating hours.'
                          : 'Ordering is unavailable for this table session.'}
              </p>
            </div>
            <Link
              href={`/r/${slug}/t/${qrToken}/bill`}
              className="px-3 py-1.5 rounded-lg bg-on-surface text-on-primary text-xs font-semibold shrink-0"
            >
              View Bill
            </Link>
          </div>
        )}

        {/* Search & Dietary Filters */}
        <div className="space-y-3">
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-outline text-[20px]">
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, biryani, paneer..."
              className="w-full h-12 pl-11 pr-4 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {(
              [
                { id: 'all', label: 'All Dishes' },
                { id: 'veg', label: 'Veg Only' },
                { id: 'egg', label: 'Egg' },
                { id: 'non_veg', label: 'Non-Veg' },
              ] as const
            ).map((chip) => {
              const active = dietFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setDietFilter(chip.id)}
                  className={`min-h-[40px] px-4 rounded-full text-xs font-semibold shrink-0 border transition-colors ${
                    active
                      ? 'bg-on-surface text-on-primary border-on-surface'
                      : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {filteredCategories.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => {
                  const allCollapsed = filteredCategories.every(
                    (c) => collapsedCategories[c.id],
                  );
                  if (allCollapsed) {
                    setCollapsedCategories({});
                  } else {
                    const next: Record<string, boolean> = {};
                    for (const c of filteredCategories) next[c.id] = true;
                    setCollapsedCategories(next);
                  }
                }}
                className="px-3.5 py-2 rounded-full bg-on-surface text-on-primary text-xs font-semibold shrink-0 flex items-center gap-1 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {filteredCategories.every((c) => collapsedCategories[c.id])
                    ? 'unfold_more'
                    : 'unfold_less'}
                </span>
                {filteredCategories.every((c) => collapsedCategories[c.id])
                  ? 'Show All'
                  : 'Collapse All'}
              </button>
              {filteredCategories.map((cat) => (
                <a
                  key={cat.id}
                  href={`#cat-${cat.id}`}
                  onClick={() =>
                    setCollapsedCategories((prev) => ({
                      ...prev,
                      [cat.id]: false,
                    }))
                  }
                  className="px-3.5 py-2 rounded-full bg-surface-container text-on-surface-variant text-xs font-semibold shrink-0 hover:bg-primary-fixed hover:text-on-primary-fixed transition-colors"
                >
                  {cat.name}
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Menu Categories */}
        {filteredCategories.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant text-center">
            <p className="text-sm text-on-surface-variant">
              No dishes match your filter right now.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredCategories.map((category) => {
              const isCollapsed = !!collapsedCategories[category.id];
              return (
                <section
                  key={category.id}
                  id={`cat-${category.id}`}
                  className="space-y-3 scroll-mt-20"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedCategories((prev) => ({
                        ...prev,
                        [category.id]: !prev[category.id],
                      }))
                    }
                    className="w-full flex items-center justify-between gap-3 text-left py-1 group cursor-pointer"
                    aria-expanded={!isCollapsed}
                  >
                    <div>
                      <h2 className="font-display text-lg font-bold text-on-surface flex items-center gap-2">
                        {category.name}
                        <span className="text-xs font-semibold text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-full">
                          {category.items.length}
                        </span>
                      </h2>
                      {category.description && (
                        <p className="text-xs text-on-surface-variant">
                          {category.description}
                        </p>
                      )}
                    </div>
                    <span className="material-symbols-outlined text-on-surface-variant group-hover:text-on-surface transition-transform">
                      {isCollapsed ? 'expand_more' : 'expand_less'}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {category.items.map((item) => {
                    const qty = getItemQuantityInCart(item.id);
                    const hasCustomizations =
                      item.variants.length > 0 ||
                      item.addons.length > 0 ||
                      item.supportsSpiceLevel;

                    return (
                      <article
                        key={item.id}
                        className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/80 shadow-sm flex justify-between gap-3"
                      >
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center gap-2">
                            <VegBadge vegTag={item.vegTag} />
                            <h3 className="font-display text-base font-semibold text-on-surface truncate">
                              {item.name}
                            </h3>
                          </div>
                          <p className="text-sm font-bold tabular-nums text-on-surface">
                            {formatInr(item.price)}
                          </p>
                          {item.description && (
                            <p className="text-xs text-on-surface-variant line-clamp-2">
                              {item.description}
                            </p>
                          )}
                          {hasCustomizations && (
                            <p className="text-[11px] font-medium text-outline">
                              Customizable
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col items-center justify-between gap-2 shrink-0 w-[96px]">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="w-[88px] h-[88px] rounded-xl object-cover border border-outline-variant/40"
                            />
                          ) : (
                            <div className="w-[88px] h-[64px] rounded-xl bg-surface-container flex items-center justify-center text-outline">
                              <span className="material-symbols-outlined">
                                dinner_dining
                              </span>
                            </div>
                          )}

                          {canOrder && (
                            <>
                              {qty === 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleQuickAdd(item)}
                                  className="w-full min-h-[40px] rounded-lg bg-surface-container-lowest border border-primary text-primary hover:bg-primary hover:text-on-primary text-xs font-bold transition-colors"
                                >
                                  + Add
                                </button>
                              ) : (
                                <div className="w-full min-h-[40px] rounded-lg bg-primary text-on-primary flex items-center justify-between px-1.5 font-bold text-sm">
                                  <button
                                    type="button"
                                    onClick={() => decrementSimpleItem(item.id)}
                                    className="w-7 h-8 flex items-center justify-center"
                                    aria-label="Remove one"
                                  >
                                    −
                                  </button>
                                  <span className="tabular-nums">{qty}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickAdd(item)}
                                    className="w-7 h-8 flex items-center justify-center"
                                    aria-label="Add one"
                                  >
                                    +
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* Sticky Bottom Cart Bar */}
      {totalCartItems > 0 && canOrder && (
        <div className="fixed bottom-0 inset-x-0 z-40 px-4 pb-safe pt-2 bg-gradient-to-t from-background via-background/95 to-transparent">
          <div className="max-w-4xl mx-auto">
            <Link
              href={`/r/${slug}/t/${qrToken}/cart`}
              className="w-full min-h-[54px] px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary ambient-shadow flex items-center justify-between transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <span className="px-2 py-0.5 rounded-md bg-white/20 text-xs font-bold tabular-nums">
                  {totalCartItems} {totalCartItems === 1 ? 'item' : 'items'}
                </span>
                <span className="font-bold text-base tabular-nums">
                  {formatInr(totalCartAmount)}
                </span>
              </div>
              <span className="font-semibold text-sm flex items-center gap-1">
                View Cart
                <span className="material-symbols-outlined text-[18px]">
                  arrow_forward
                </span>
              </span>
            </Link>
          </div>
        </div>
      )}

      {customizingItem && (
        <ItemCustomizationSheet
          item={customizingItem}
          onClose={() => setCustomizingItem(null)}
          onSave={handleSaveCustomItem}
        />
      )}
    </div>
  );
}
