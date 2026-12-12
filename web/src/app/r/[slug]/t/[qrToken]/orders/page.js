"use strict";
'use client';
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = CustomerOrdersPage;
const link_1 = __importDefault(require("next/link"));
const navigation_1 = require("next/navigation");
const react_1 = require("react");
const CustomerHeader_1 = require("@/components/CustomerHeader");
const StatusBadge_1 = require("@/components/StatusBadge");
const api_1 = require("@/lib/api");
const storage_1 = require("@/lib/storage");
function CustomerOrdersPage() {
    const params = (0, navigation_1.useParams)();
    const router = (0, navigation_1.useRouter)();
    const { slug, qrToken } = params;
    const [session, setSession] = (0, react_1.useState)(null);
    const [orders, setOrders] = (0, react_1.useState)([]);
    const [loading, setLoading] = (0, react_1.useState)(true);
    const [requestingBill, setRequestingBill] = (0, react_1.useState)(false);
    const [error, setError] = (0, react_1.useState)(null);
    const fetchOrders = (0, react_1.useCallback)(async (sess) => {
        try {
            const data = await (0, api_1.apiFetch)(`/sessions/${sess.sessionId}/orders`, { sessionToken: sess.sessionToken });
            setOrders([...data].reverse());
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Unable to load orders');
        }
        finally {
            setLoading(false);
        }
    }, []);
    (0, react_1.useEffect)(() => {
        const sess = (0, storage_1.getCustomerSession)(slug, qrToken);
        if (!sess) {
            setLoading(false);
            setError('No active table session found. Please scan your table QR.');
            return;
        }
        setSession(sess);
        void fetchOrders(sess);
        const sseUrl = `${api_1.API_BASE_URL}/sessions/${sess.sessionId}/events?token=${encodeURIComponent(sess.sessionToken)}`;
        const es = new EventSource(sseUrl);
        const reload = () => {
            void fetchOrders(sess);
        };
        es.addEventListener('order.placed', reload);
        es.addEventListener('order.status_changed', reload);
        es.addEventListener('bill.updated', reload);
        es.addEventListener('session.updated', reload);
        const pollTimer = window.setInterval(reload, 15000);
        return () => {
            es.close();
            window.clearInterval(pollTimer);
        };
    }, [slug, qrToken, fetchOrders]);
    const handleRequestBill = async () => {
        if (!session)
            return;
        setRequestingBill(true);
        setError(null);
        try {
            await (0, api_1.apiFetch)(`/sessions/${session.sessionId}/request-bill`, {
                method: 'POST',
                sessionToken: session.sessionToken,
            });
            router.push(`/r/${slug}/t/${qrToken}/bill`);
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Unable to request bill yet');
            setRequestingBill(false);
        }
    };
    const hasBillableOrders = orders.some((o) => o.status === 'accepted' ||
        o.status === 'preparing' ||
        o.status === 'served');
    return (<div className="min-h-screen bg-background pb-28">
      <CustomerHeader_1.CustomerHeader slug={slug} qrToken={qrToken} title={`Your Orders${session ? ` • Table ${session.tableNumber}` : ''}`} subtitle={session?.restaurantName} activeTab="orders"/>

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        <div className="flex items-center justify-between px-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-secondary">
            <span className="w-2 h-2 rounded-full bg-secondary animate-pulse"/>
            Live Kitchen Updates
          </span>
          <span className="text-xs text-on-surface-variant">
            {orders.length} {orders.length === 1 ? 'round' : 'rounds'}
          </span>
        </div>

        {error && (<div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
            {error}
          </div>)}

        {loading ? (<div className="bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant text-center text-sm text-on-surface-variant">
            Loading orders...
          </div>) : orders.length === 0 ? (<div className="bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant text-center space-y-4">
            <span className="material-symbols-outlined text-[42px] text-outline">
              receipt_long
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface">
                No orders placed yet
              </h2>
              <p className="text-sm text-on-surface-variant mt-1">
                Browse the menu and send your first round to the kitchen.
              </p>
            </div>
            <link_1.default href={`/r/${slug}/t/${qrToken}`} className="inline-flex min-h-[48px] px-5 rounded-lg bg-primary text-on-primary font-semibold text-sm items-center justify-center">
              Open Menu
            </link_1.default>
          </div>) : (<div className="space-y-4">
            {orders.map((order) => (<section key={order.id} className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/80 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-outline-variant/40">
                  <div>
                    <h2 className="font-display text-base font-bold text-on-surface">
                      Round #{order.roundNumber}
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      {new Date(order.createdAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                })}{' '}
                      • Placed by {order.placedBy}
                    </p>
                  </div>
                  <StatusBadge_1.OrderStatusBadge status={order.status}/>
                </div>

                {order.rejectionReason && (<p className="text-xs text-error bg-error-container/50 rounded-lg px-3 py-2">
                    Note: {order.rejectionReason}
                  </p>)}

                <ul className="space-y-2">
                  {order.items.map((item) => (<li key={item.id} className={`flex items-start justify-between gap-3 text-sm ${item.isVoided ? 'line-through text-outline' : ''}`}>
                      <div className="min-w-0">
                        <span className="font-semibold text-primary mr-1.5 tabular-nums">
                          {item.quantity}×
                        </span>
                        <span className="font-medium text-on-surface">
                          {item.itemName}
                          {item.variantName ? ` (${item.variantName})` : ''}
                        </span>
                        {item.addonNames.length > 0 && (<p className="text-xs text-on-surface-variant ml-5">
                            + {item.addonNames.join(', ')}
                          </p>)}
                      </div>
                      <span className="font-medium tabular-nums text-on-surface shrink-0">
                        {(0, storage_1.formatInr)(item.lineTotal)}
                      </span>
                    </li>))}
                </ul>

                <div className="pt-2 border-t border-outline-variant/40 flex items-center justify-between text-sm font-bold">
                  <span className="text-on-surface-variant">Round Subtotal</span>
                  <span className="tabular-nums text-on-surface">
                    {(0, storage_1.formatInr)(order.subtotal)}
                  </span>
                </div>
              </section>))}
          </div>)}
      </main>

      <div className="fixed bottom-0 inset-x-0 z-40 px-4 pb-safe pt-3 bg-surface-container-lowest border-t border-outline-variant/60">
        <div className="max-w-lg mx-auto flex items-center gap-3">
          <link_1.default href={`/r/${slug}/t/${qrToken}`} className="flex-1 min-h-[48px] rounded-xl border border-outline-variant bg-surface-container-lowest hover:bg-surface-container text-on-surface font-semibold text-sm flex items-center justify-center">
            + Order More Items
          </link_1.default>
          <button type="button" disabled={!hasBillableOrders || requestingBill} onClick={handleRequestBill} className="flex-1 min-h-[48px] rounded-xl bg-primary hover:bg-primary-container disabled:opacity-50 text-on-primary font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors">
            <span className="material-symbols-outlined text-[18px]">
              receipt_long
            </span>
            {requestingBill ? 'Preparing Bill...' : 'Request Bill'}
          </button>
        </div>
      </div>
    </div>);
}
//# sourceMappingURL=page.js.map