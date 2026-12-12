"use strict";
'use client';
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = CustomerCartPage;
const link_1 = __importDefault(require("next/link"));
const navigation_1 = require("next/navigation");
const react_1 = require("react");
const CustomerHeader_1 = require("@/components/CustomerHeader");
const ItemCustomizationSheet_1 = require("@/components/ItemCustomizationSheet");
const VegBadge_1 = require("@/components/VegBadge");
const api_1 = require("@/lib/api");
const storage_1 = require("@/lib/storage");
function CustomerCartPage() {
    const params = (0, navigation_1.useParams)();
    const router = (0, navigation_1.useRouter)();
    const { slug, qrToken } = params;
    const [session, setSession] = (0, react_1.useState)(null);
    const [cart, setCart] = (0, react_1.useState)([]);
    const [menuItemsById, setMenuItemsById] = (0, react_1.useState)(new Map());
    const [editingCartItem, setEditingCartItem] = (0, react_1.useState)(null);
    const [orderNotes, setOrderNotes] = (0, react_1.useState)('');
    const [submitting, setSubmitting] = (0, react_1.useState)(false);
    const [error, setError] = (0, react_1.useState)(null);
    const idempotencyKeyRef = (0, react_1.useRef)(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`);
    (0, react_1.useEffect)(() => {
        setSession((0, storage_1.getCustomerSession)(slug, qrToken));
        setCart((0, storage_1.getCart)(slug, qrToken));
        (0, api_1.apiFetch)(`/r/${slug}/menu`)
            .then((menu) => {
            const map = new Map();
            for (const cat of menu.categories) {
                for (const item of cat.items) {
                    map.set(item.id, item);
                }
            }
            setMenuItemsById(map);
        })
            .catch(() => undefined);
    }, [slug, qrToken]);
    const updateCart = (next) => {
        setCart(next);
        (0, storage_1.saveCart)(slug, qrToken, next);
    };
    const changeQty = (cartKey, delta) => {
        const updated = cart
            .map((item) => item.cartKey === cartKey
            ? { ...item, quantity: item.quantity + delta }
            : item)
            .filter((item) => item.quantity > 0);
        updateCart(updated);
    };
    const handleSaveEdited = (updatedItem) => {
        if (!editingCartItem)
            return;
        const next = cart.map((c) => c.cartKey === editingCartItem.cartKey ? updatedItem : c);
        updateCart(next);
        setEditingCartItem(null);
    };
    const handlePlaceOrder = async () => {
        if (!session) {
            setError('Table session missing. Please scan your table QR again.');
            return;
        }
        if (cart.length === 0)
            return;
        setSubmitting(true);
        setError(null);
        try {
            await (0, api_1.apiFetch)(`/sessions/${session.sessionId}/orders`, {
                method: 'POST',
                sessionToken: session.sessionToken,
                idempotencyKey: idempotencyKeyRef.current,
                body: JSON.stringify({
                    notes: orderNotes.trim() || undefined,
                    items: cart.map((item) => ({
                        menuItemId: item.menuItemId,
                        variantId: item.variantId,
                        addonIds: item.addonIds.length > 0 ? item.addonIds : undefined,
                        quantity: item.quantity,
                        spiceLevel: item.spiceLevel,
                        notes: item.notes,
                    })),
                }),
            });
            (0, storage_1.clearCart)(slug, qrToken);
            router.push(`/r/${slug}/t/${qrToken}/orders`);
        }
        catch (err) {
            setError(err instanceof api_1.ApiError
                ? err.message
                : 'Failed to place order. Please try again.');
            setSubmitting(false);
        }
    };
    const totalAmount = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const editingMenuItem = editingCartItem
        ? menuItemsById.get(editingCartItem.menuItemId) ?? null
        : null;
    return (<div className="min-h-screen bg-background pb-28">
      <CustomerHeader_1.CustomerHeader slug={slug} qrToken={qrToken} title={`Your Cart${session ? ` (Table ${session.tableNumber})` : ''}`} subtitle={session?.restaurantName} backHref={`/r/${slug}/t/${qrToken}`}/>

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        {cart.length === 0 ? (<div className="bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant text-center space-y-4">
            <span className="material-symbols-outlined text-[42px] text-outline">
              shopping_bag
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface">
                Your cart is empty
              </h2>
              <p className="text-sm text-on-surface-variant mt-1">
                Browse the menu to add dishes to your order.
              </p>
            </div>
            <link_1.default href={`/r/${slug}/t/${qrToken}`} className="inline-flex min-h-[48px] px-5 rounded-lg bg-primary text-on-primary font-semibold text-sm items-center justify-center">
              Browse Menu
            </link_1.default>
          </div>) : (<>
            <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/80 divide-y divide-outline-variant/50 shadow-sm">
              {cart.map((item) => {
                const canCustomize = menuItemsById.has(item.menuItemId);
                return (<div key={item.cartKey} className="p-4 flex justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <VegBadge_1.VegBadge vegTag={item.vegTag}/>
                        <h3 className="font-display text-base font-semibold text-on-surface truncate">
                          {item.itemName}
                        </h3>
                      </div>
                      {item.variantName && (<p className="text-xs text-on-surface-variant">
                          Portion: {item.variantName}
                        </p>)}
                      {item.addonNames.length > 0 && (<p className="text-xs text-on-surface-variant">
                          Add-ons: {item.addonNames.join(', ')}
                        </p>)}
                      {item.spiceLevel && (<p className="text-xs text-on-surface-variant capitalize">
                          Spice: {item.spiceLevel}
                        </p>)}
                      {item.notes && (<p className="text-xs italic text-outline">
                          “{item.notes}”
                        </p>)}
                      {canCustomize && (<button type="button" onClick={() => setEditingCartItem(item)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline pt-1">
                          <span className="material-symbols-outlined text-[15px]">
                            tune
                          </span>
                          Customize
                        </button>)}
                    </div>

                    <div className="flex flex-col items-end justify-between gap-2 shrink-0">
                      <span className="font-bold text-sm tabular-nums text-on-surface">
                        {(0, storage_1.formatInr)(item.unitPrice * item.quantity)}
                      </span>
                      <div className="flex items-center border border-outline-variant rounded-lg h-9 bg-surface-container-low">
                        <button type="button" onClick={() => changeQty(item.cartKey, -1)} className="w-8 h-9 flex items-center justify-center text-primary font-bold" aria-label="Decrease">
                          <span className="material-symbols-outlined text-[16px]">
                            remove
                          </span>
                        </button>
                        <span className="w-7 text-center text-xs font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button type="button" onClick={() => changeQty(item.cartKey, 1)} className="w-8 h-9 flex items-center justify-center text-primary font-bold" aria-label="Increase">
                          <span className="material-symbols-outlined text-[16px]">
                            add
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>);
            })}
            </section>

            <section className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/80 shadow-sm space-y-2">
              <label htmlFor="order-notes" className="block text-sm font-semibold text-on-surface">
                Kitchen Notes (Optional)
              </label>
              <textarea id="order-notes" rows={2} maxLength={500} value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder="e.g. Serve starters before mains, Jain preparation..." className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary resize-none"/>
            </section>

            {error && (<div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
                {error}
              </div>)}
          </>)}
      </main>

      {cart.length > 0 && (<div className="fixed bottom-0 inset-x-0 z-40 px-4 pb-safe pt-3 bg-surface-container-lowest border-t border-outline-variant/60">
          <div className="max-w-lg mx-auto">
            <button type="button" disabled={submitting} onClick={handlePlaceOrder} className="w-full min-h-[52px] rounded-xl bg-primary hover:bg-primary-container disabled:opacity-60 text-on-primary font-semibold text-base flex items-center justify-center gap-2 shadow-sm tabular-nums transition-colors">
              {submitting
                ? 'Sending to Kitchen...'
                : `Place Order • ${(0, storage_1.formatInr)(totalAmount)}`}
            </button>
          </div>
        </div>)}

      {editingCartItem && editingMenuItem && (<ItemCustomizationSheet_1.ItemCustomizationSheet item={editingMenuItem} initialSelection={editingCartItem} onClose={() => setEditingCartItem(null)} onSave={handleSaveEdited}/>)}
    </div>);
}
//# sourceMappingURL=page.js.map