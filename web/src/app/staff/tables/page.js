"use strict";
'use client';
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = StaffTablesGridPage;
const navigation_1 = require("next/navigation");
const react_1 = require("react");
const StaffHeader_1 = require("@/components/StaffHeader");
const StatusBadge_1 = require("@/components/StatusBadge");
const api_1 = require("@/lib/api");
const sound_1 = require("@/lib/sound");
const storage_1 = require("@/lib/storage");
const LIVE_BADGE = {
    free: {
        label: 'Free',
        badgeClass: 'bg-surface-container text-on-surface-variant',
        borderClass: 'border-outline-variant/70',
    },
    pending_session: {
        label: 'Scanned (Pending)',
        badgeClass: 'bg-[#FEF3C7] text-[#D97706]',
        borderClass: 'border-[#F59E0B]/60',
    },
    pending_orders: {
        label: 'Pending Orders',
        badgeClass: 'bg-[#FFEDD5] text-primary',
        borderClass: 'border-primary',
    },
    occupied: {
        label: 'Occupied',
        badgeClass: 'bg-[#E0E7FF] text-[#4338CA]',
        borderClass: 'border-[#4338CA]/50',
    },
    bill_requested: {
        label: 'Bill Requested',
        badgeClass: 'bg-error-container text-error',
        borderClass: 'border-error',
    },
    paid: {
        label: 'Paid',
        badgeClass: 'bg-secondary-fixed text-on-secondary-fixed',
        borderClass: 'border-secondary',
    },
};
function StaffTablesGridPage() {
    const router = (0, navigation_1.useRouter)();
    const [staff, setStaff] = (0, react_1.useState)(null);
    const [tables, setTables] = (0, react_1.useState)([]);
    const [filter, setFilter] = (0, react_1.useState)('all');
    const [isOpen, setIsOpen] = (0, react_1.useState)(true);
    const [acceptingOrders, setAcceptingOrders] = (0, react_1.useState)(true);
    const [soundEnabled, setSoundEnabled] = (0, react_1.useState)(true);
    const soundRef = (0, react_1.useRef)(true);
    soundRef.current = soundEnabled;
    const [error, setError] = (0, react_1.useState)(null);
    const [actionMsg, setActionMsg] = (0, react_1.useState)(null);
    const [moveFromTable, setMoveFromTable] = (0, react_1.useState)(null);
    const [moveTargetId, setMoveTargetId] = (0, react_1.useState)('');
    const [mergeSourceId, setMergeSourceId] = (0, react_1.useState)('');
    const [mergeTargetSessionId, setMergeTargetSessionId] = (0, react_1.useState)('');
    const [showMergeModal, setShowMergeModal] = (0, react_1.useState)(false);
    const [orderForTable, setOrderForTable] = (0, react_1.useState)(null);
    const [staffMenu, setStaffMenu] = (0, react_1.useState)([]);
    const [manualItems, setManualItems] = (0, react_1.useState)({});
    const [activeTable, setActiveTable] = (0, react_1.useState)(null);
    const [sessionOrders, setSessionOrders] = (0, react_1.useState)([]);
    const [sessionBill, setSessionBill] = (0, react_1.useState)(null);
    const [payMethod, setPayMethod] = (0, react_1.useState)('upi');
    const [payRef, setPayRef] = (0, react_1.useState)('');
    const [discountType, setDiscountType] = (0, react_1.useState)('percent');
    const [discountValue, setDiscountValue] = (0, react_1.useState)('');
    const [discountReason, setDiscountReason] = (0, react_1.useState)('');
    const loadTables = (0, react_1.useCallback)(async () => {
        try {
            const [tbls, rest] = await Promise.all([
                (0, api_1.apiFetch)('/tables', { useStaffAuth: true }),
                (0, api_1.apiFetch)('/restaurant', {
                    useStaffAuth: true,
                }),
            ]);
            setTables(tbls);
            setIsOpen(rest.isOpen);
            setAcceptingOrders(rest.acceptingOrders);
        }
        catch (err) {
            if (err instanceof api_1.ApiError && err.status === 401) {
                router.push('/staff/login');
                return;
            }
            setError(err instanceof api_1.ApiError ? err.message : 'Failed to load tables');
        }
    }, [router]);
    (0, react_1.useEffect)(() => {
        const auth = (0, storage_1.getStaffAuth)();
        if (!auth) {
            router.push('/staff/login');
            return;
        }
        setStaff(auth.staff);
        void loadTables();
        const es = new EventSource(`${api_1.API_BASE_URL}/realtime/staff/events?accessToken=${encodeURIComponent(auth.accessToken)}`);
        const onAlert = (ev) => {
            try {
                const parsed = JSON.parse(ev.data);
                if (parsed.alertSound && soundRef.current) {
                    (0, sound_1.playOrderAlertChime)();
                }
            }
            catch {
            }
            void loadTables();
        };
        es.addEventListener('order.placed', onAlert);
        es.addEventListener('bill.updated', onAlert);
        es.addEventListener('table.status_changed', () => void loadTables());
        es.addEventListener('session.updated', () => void loadTables());
        const timer = window.setInterval(() => void loadTables(), 15000);
        return () => {
            es.close();
            window.clearInterval(timer);
        };
    }, [router, loadTables]);
    const loadSessionDrawer = async (table) => {
        if (!table.currentSessionId)
            return;
        setActiveTable(table);
        setError(null);
        try {
            const [ords, bills] = await Promise.all([
                (0, api_1.apiFetch)(`/orders?sessionId=${table.currentSessionId}`, { useStaffAuth: true }),
                (0, api_1.apiFetch)(`/bills?sessionId=${table.currentSessionId}`, { useStaffAuth: true }),
            ]);
            setSessionOrders(ords);
            if (bills[0]?.id) {
                const fullBill = await (0, api_1.apiFetch)(`/bills/${bills[0].id}`, {
                    useStaffAuth: true,
                });
                setSessionBill(fullBill);
            }
            else {
                setSessionBill(null);
            }
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Failed to load session details');
        }
    };
    const handleOpenSession = async (table) => {
        try {
            await (0, api_1.apiFetch)(`/tables/${table.id}/open-session`, {
                method: 'POST',
                useStaffAuth: true,
                body: JSON.stringify({}),
            });
            await loadTables();
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Failed to open table');
        }
    };
    const handleMoveSession = async () => {
        if (!moveFromTable || !moveTargetId)
            return;
        try {
            await (0, api_1.apiFetch)(`/tables/${moveFromTable.id}/move-session`, {
                method: 'POST',
                useStaffAuth: true,
                body: JSON.stringify({ targetTableId: moveTargetId }),
            });
            setMoveFromTable(null);
            setMoveTargetId('');
            await loadTables();
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Move failed');
        }
    };
    const handleMergeTables = async () => {
        if (!mergeSourceId || !mergeTargetSessionId)
            return;
        try {
            await (0, api_1.apiFetch)('/tables/merge', {
                method: 'POST',
                useStaffAuth: true,
                body: JSON.stringify({
                    sourceTableId: mergeSourceId,
                    targetSessionId: mergeTargetSessionId,
                }),
            });
            setShowMergeModal(false);
            setMergeSourceId('');
            setMergeTargetSessionId('');
            await loadTables();
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Merge failed');
        }
    };
    const openManualOrderModal = async (table) => {
        setOrderForTable(table);
        setManualItems({});
        if (staffMenu.length === 0) {
            const menu = await (0, api_1.apiFetch)('/menu', {
                useStaffAuth: true,
            });
            setStaffMenu(menu);
        }
    };
    const submitManualOrder = async () => {
        if (!orderForTable?.currentSessionId)
            return;
        const items = Object.entries(manualItems)
            .filter(([, qty]) => qty > 0)
            .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
        if (items.length === 0)
            return;
        try {
            await (0, api_1.apiFetch)('/orders', {
                method: 'POST',
                useStaffAuth: true,
                body: JSON.stringify({
                    sessionId: orderForTable.currentSessionId,
                    autoAccept: true,
                    items,
                }),
            });
            setOrderForTable(null);
            setActionMsg(`Order placed for Table ${orderForTable.number}`);
            await loadTables();
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Manual order failed');
        }
    };
    const handleApplyOwnerDiscount = async () => {
        if (!sessionBill || !discountValue || !discountReason.trim())
            return;
        try {
            const updated = await (0, api_1.apiFetch)(`/bills/${sessionBill.id}/discount`, {
                method: 'POST',
                useStaffAuth: true,
                body: JSON.stringify({
                    type: discountType,
                    value: Number(discountValue),
                    reason: discountReason.trim(),
                }),
            });
            setSessionBill(updated);
            setDiscountValue('');
            setDiscountReason('');
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Discount failed');
        }
    };
    const handleMarkPaid = async () => {
        if (!sessionBill)
            return;
        try {
            const paid = await (0, api_1.apiFetch)(`/bills/${sessionBill.id}/mark-paid`, {
                method: 'POST',
                useStaffAuth: true,
                body: JSON.stringify({
                    method: payMethod,
                    reference: payRef.trim() || undefined,
                }),
            });
            setSessionBill(paid);
            setPayRef('');
            setActionMsg(`Bill marked paid (${paid.invoiceNumber})`);
            await loadTables();
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Payment failed');
        }
    };
    const handleCloseSession = async () => {
        if (!activeTable?.currentSessionId)
            return;
        try {
            await (0, api_1.apiFetch)(`/sessions/${activeTable.currentSessionId}/close`, {
                method: 'POST',
                useStaffAuth: true,
                body: JSON.stringify({}),
            });
            setActiveTable(null);
            setSessionBill(null);
            await loadTables();
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Close session failed');
        }
    };
    const toggleStatus = async (patch) => {
        const res = await (0, api_1.apiFetch)('/restaurant/status', {
            method: 'PATCH',
            useStaffAuth: true,
            body: JSON.stringify(patch),
        });
        setIsOpen(res.isOpen);
        setAcceptingOrders(res.acceptingOrders);
    };
    const filteredTables = filter === 'all'
        ? tables
        : tables.filter((t) => t.liveStatus === filter);
    const freeTables = tables.filter((t) => t.liveStatus === 'free' && t.isActive);
    const openSessions = tables.filter((t) => t.currentSessionId !== null);
    return (<div className="min-h-screen bg-background">
      <StaffHeader_1.StaffHeader activeRoute="tables" staff={staff} isOpen={isOpen} acceptingOrders={acceptingOrders} onToggleOpen={() => void toggleStatus({ isOpen: !isOpen })} onToggleAccepting={() => void toggleStatus({ acceptingOrders: !acceptingOrders })} soundEnabled={soundEnabled} onToggleSound={() => setSoundEnabled((s) => !s)}/>

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
            { id: 'all', label: `All (${tables.length})` },
            { id: 'free', label: 'Free' },
            { id: 'occupied', label: 'Occupied' },
            { id: 'pending_orders', label: 'Pending Orders' },
            { id: 'bill_requested', label: 'Bill Requested' },
            { id: 'paid', label: 'Paid' },
        ].map((tab) => (<button key={tab.id} type="button" onClick={() => setFilter(tab.id)} className={`min-h-[40px] px-4 rounded-full text-xs font-semibold border transition-colors ${filter === tab.id
                ? 'bg-on-surface text-on-primary border-on-surface'
                : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container'}`}>
                {tab.label}
              </button>))}
          </div>

          <button type="button" onClick={() => setShowMergeModal(true)} className="min-h-[42px] px-4 rounded-lg border border-outline-variant bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[18px]">
              call_merge
            </span>
            Merge Tables
          </button>
        </div>

        {error && (<div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium flex justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="font-bold">
              ×
            </button>
          </div>)}

        {actionMsg && (<div className="p-3.5 rounded-xl bg-secondary-fixed text-on-secondary-fixed text-sm font-medium flex justify-between">
            <span>{actionMsg}</span>
            <button type="button" onClick={() => setActionMsg(null)} className="font-bold">
              ×
            </button>
          </div>)}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredTables.map((table) => {
            const style = LIVE_BADGE[table.liveStatus];
            return (<article key={table.id} className={`bg-surface-container-lowest rounded-2xl p-4 border-2 shadow-sm flex flex-col justify-between gap-4 ${style.borderClass}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-on-surface">
                      Table {table.number}
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      {table.name ? `${table.name} • ` : ''}
                      {table.capacity} seats
                    </p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${style.badgeClass}`}>
                    {style.label}
                  </span>
                </div>

                {table.currentSession &&
                    table.currentSession.pendingOrdersCount > 0 && (<p className="text-xs font-semibold text-primary">
                      {table.currentSession.pendingOrdersCount} order(s) waiting
                      for acceptance
                    </p>)}

                <div className="flex flex-wrap gap-2">
                  {!table.currentSessionId ? (<button type="button" onClick={() => void handleOpenSession(table)} className="flex-1 min-h-[42px] rounded-lg bg-primary text-on-primary text-xs font-semibold">
                      Open Session
                    </button>) : (<>
                      <button type="button" onClick={() => void loadSessionDrawer(table)} className="flex-1 min-h-[42px] rounded-lg bg-on-surface text-on-primary text-xs font-semibold">
                        View Session / Bill
                      </button>
                      <button type="button" onClick={() => void openManualOrderModal(table)} className="min-h-[42px] px-3 rounded-lg bg-primary-fixed text-on-primary-fixed text-xs font-semibold" title="Order for Table">
                        + Order
                      </button>
                      <button type="button" onClick={() => setMoveFromTable(table)} className="min-h-[42px] px-2.5 rounded-lg border border-outline-variant text-xs font-semibold" title="Move Session">
                        <span className="material-symbols-outlined text-[18px]">
                          swap_horiz
                        </span>
                      </button>
                    </>)}
                </div>
              </article>);
        })}
        </div>
      </main>

      
      {moveFromTable && (<div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant space-y-4">
            <h3 className="font-display text-lg font-bold">
              Move Table {moveFromTable.number} Session
            </h3>
            <select value={moveTargetId} onChange={(e) => setMoveTargetId(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm">
              <option value="">Select destination free table...</option>
              {freeTables.map((t) => (<option key={t.id} value={t.id}>
                  Table {t.number} {t.name ? `(${t.name})` : ''}
                </option>))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMoveFromTable(null)} className="min-h-[40px] px-4 rounded-lg border border-outline-variant text-xs font-semibold">
                Cancel
              </button>
              <button type="button" onClick={() => void handleMoveSession()} className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold">
                Move Session
              </button>
            </div>
          </div>
        </div>)}

      
      {showMergeModal && (<div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant space-y-4">
            <h3 className="font-display text-lg font-bold">Merge Tables</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Source Table
                </label>
                <select value={mergeSourceId} onChange={(e) => setMergeSourceId(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm">
                  <option value="">Select table to merge from...</option>
                  {tables.map((t) => (<option key={t.id} value={t.id}>
                      Table {t.number} ({t.liveStatus})
                    </option>))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Target Active Session
                </label>
                <select value={mergeTargetSessionId} onChange={(e) => setMergeTargetSessionId(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm">
                  <option value="">Select target table session...</option>
                  {openSessions.map((t) => (<option key={t.id} value={t.currentSessionId}>
                      Table {t.number} ({t.liveStatus})
                    </option>))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowMergeModal(false)} className="min-h-[40px] px-4 rounded-lg border border-outline-variant text-xs font-semibold">
                Cancel
              </button>
              <button type="button" onClick={() => void handleMergeTables()} className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold">
                Merge
              </button>
            </div>
          </div>
        </div>)}

      
      {orderForTable && (<div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl border border-outline-variant max-h-[85vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-outline-variant/60 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                Order for Table {orderForTable.number}
              </h3>
              <button type="button" onClick={() => setOrderForTable(null)} className="w-9 h-9 rounded-lg hover:bg-surface-container flex items-center justify-center">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {staffMenu.map((cat) => (<div key={cat.id} className="space-y-2">
                  <h4 className="font-display text-sm font-bold text-on-surface-variant">
                    {cat.name}
                  </h4>
                  {cat.items
                    .filter((i) => i.isAvailable)
                    .map((item) => {
                    const q = manualItems[item.id] ?? 0;
                    return (<div key={item.id} className="flex items-center justify-between gap-3 py-2 border-b border-outline-variant/40">
                          <div>
                            <p className="text-sm font-semibold">{item.name}</p>
                            <p className="text-xs text-on-surface-variant tabular-nums">
                              {(0, storage_1.formatInr)(item.price)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => setManualItems((m) => ({
                            ...m,
                            [item.id]: Math.max(0, (m[item.id] ?? 0) - 1),
                        }))} className="w-8 h-8 rounded-lg border border-outline-variant font-bold">
                              −
                            </button>
                            <span className="w-6 text-center text-sm font-semibold tabular-nums">
                              {q}
                            </span>
                            <button type="button" onClick={() => setManualItems((m) => ({
                            ...m,
                            [item.id]: (m[item.id] ?? 0) + 1,
                        }))} className="w-8 h-8 rounded-lg bg-primary text-on-primary font-bold">
                              +
                            </button>
                          </div>
                        </div>);
                })}
                </div>))}
            </div>
            <div className="p-4 border-t border-outline-variant/60 flex justify-end gap-2">
              <button type="button" onClick={() => setOrderForTable(null)} className="min-h-[44px] px-4 rounded-lg border border-outline-variant text-xs font-semibold">
                Cancel
              </button>
              <button type="button" onClick={() => void submitManualOrder()} className="min-h-[44px] px-5 rounded-lg bg-primary text-on-primary text-xs font-semibold">
                Send Accepted Order
              </button>
            </div>
          </div>
        </div>)}

      
      {activeTable && (<div className="fixed inset-0 z-50 bg-black/45 flex justify-end">
          <div className="w-full max-w-md bg-surface-container-lowest h-full overflow-y-auto p-5 space-y-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-outline-variant/60 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold">
                  Table {activeTable.number} Session
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Status: {activeTable.liveStatus}
                </p>
              </div>
              <button type="button" onClick={() => {
                setActiveTable(null);
                setSessionBill(null);
            }} className="w-9 h-9 rounded-lg hover:bg-surface-container flex items-center justify-center">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="space-y-2">
              <h4 className="font-display text-sm font-bold">Orders</h4>
              {sessionOrders.length === 0 ? (<p className="text-xs text-on-surface-variant">No orders yet.</p>) : (sessionOrders.map((ord) => (<div key={ord.id} className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/50 space-y-1.5 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="font-bold">Round #{ord.roundNumber}</span>
                      <StatusBadge_1.OrderStatusBadge status={ord.status}/>
                    </div>
                    {ord.items.map((i) => (<div key={i.id} className="flex justify-between">
                        <span>
                          {i.quantity}× {i.itemName}
                        </span>
                        <span className="tabular-nums">
                          {(0, storage_1.formatInr)(i.lineTotal)}
                        </span>
                      </div>))}
                  </div>)))}
            </div>

            {sessionBill && (<div className="space-y-4 border-t border-outline-variant/60 pt-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold">
                    Counter Bill ({sessionBill.status.toUpperCase()})
                  </h4>
                  {sessionBill.invoiceNumber && (<span className="text-xs font-bold text-secondary tabular-nums">
                      {sessionBill.invoiceNumber}
                    </span>)}
                </div>

                <div className="text-xs space-y-1 bg-surface-container-low p-3 rounded-xl">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="tabular-nums">
                      {(0, storage_1.formatInr)(sessionBill.subtotal)}
                    </span>
                  </div>
                  {sessionBill.discount > 0 && (<div className="flex justify-between text-secondary">
                      <span>Discount</span>
                      <span className="tabular-nums">
                        -{(0, storage_1.formatInr)(sessionBill.discount)}
                      </span>
                    </div>)}
                  <div className="flex justify-between">
                    <span>CGST + SGST</span>
                    <span className="tabular-nums">
                      {(0, storage_1.formatInr)(sessionBill.cgst + sessionBill.sgst)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-sm pt-1 border-t border-outline-variant/50">
                    <span>Total Payable</span>
                    <span className="tabular-nums text-primary">
                      {(0, storage_1.formatInr)(sessionBill.total)}
                    </span>
                  </div>
                </div>

                {sessionBill.status !== 'paid' &&
                    sessionBill.status !== 'closed' && (<>
                      {staff?.role === 'owner' && (<div className="p-3 rounded-xl border border-outline-variant space-y-2">
                          <p className="text-xs font-bold">
                            Owner Discount (Optional)
                          </p>
                          <div className="flex gap-2">
                            <select value={discountType} onChange={(e) => setDiscountType(e.target.value)} className="h-10 px-2 rounded-lg border border-outline-variant text-xs">
                              <option value="percent">%</option>
                              <option value="flat">₹ Flat</option>
                            </select>
                            <input type="number" placeholder="Value" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} className="flex-1 h-10 px-2.5 rounded-lg border border-outline-variant text-xs"/>
                          </div>
                          <input type="text" placeholder="Reason" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} className="w-full h-10 px-2.5 rounded-lg border border-outline-variant text-xs"/>
                          <button type="button" onClick={() => void handleApplyOwnerDiscount()} className="w-full min-h-[38px] rounded-lg border border-primary text-primary text-xs font-semibold">
                            Apply Discount
                          </button>
                        </div>)}

                      <div className="p-3 rounded-xl border border-outline-variant space-y-2.5">
                        <p className="text-xs font-bold">
                          Record Counter Payment
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {['cash', 'upi', 'card'].map((m) => (<button key={m} type="button" onClick={() => setPayMethod(m)} className={`min-h-[40px] rounded-lg border text-xs font-bold uppercase ${payMethod === m
                            ? 'bg-on-surface text-on-primary border-on-surface'
                            : 'border-outline-variant text-on-surface'}`}>
                              {m}
                            </button>))}
                        </div>
                        <input type="text" placeholder="UPI / Card Reference (optional)" value={payRef} onChange={(e) => setPayRef(e.target.value)} className="w-full h-10 px-2.5 rounded-lg border border-outline-variant text-xs"/>
                        <button type="button" onClick={() => void handleMarkPaid()} className="w-full min-h-[44px] rounded-lg bg-secondary text-on-secondary text-xs font-semibold">
                          Mark Paid ({(0, storage_1.formatInr)(sessionBill.balanceDue)})
                        </button>
                      </div>
                    </>)}
              </div>)}

            <button type="button" onClick={() => void handleCloseSession()} className="w-full min-h-[44px] rounded-lg border border-error text-error text-xs font-semibold hover:bg-error-container/30">
              Close Session &amp; Free Table
            </button>
          </div>
        </div>)}
    </div>);
}
//# sourceMappingURL=page.js.map