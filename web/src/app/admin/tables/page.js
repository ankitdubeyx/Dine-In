"use strict";
'use client';
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = AdminTablesQrPage;
const navigation_1 = require("next/navigation");
const qrcode_1 = __importDefault(require("qrcode"));
const react_1 = require("react");
const StaffHeader_1 = require("@/components/StaffHeader");
const api_1 = require("@/lib/api");
const storage_1 = require("@/lib/storage");
function AdminTablesQrPage() {
    const router = (0, navigation_1.useRouter)();
    const [staff, setStaff] = (0, react_1.useState)(null);
    const [slug, setSlug] = (0, react_1.useState)('spice-garden');
    const [tables, setTables] = (0, react_1.useState)([]);
    const [qrPreviews, setQrPreviews] = (0, react_1.useState)({});
    const [universalQr, setUniversalQr] = (0, react_1.useState)('');
    const [error, setError] = (0, react_1.useState)(null);
    const [showAddModal, setShowAddModal] = (0, react_1.useState)(false);
    const [newNumber, setNewNumber] = (0, react_1.useState)('');
    const [newName, setNewName] = (0, react_1.useState)('');
    const [newCapacity, setNewCapacity] = (0, react_1.useState)('4');
    const loadTables = (0, react_1.useCallback)(async () => {
        try {
            const [tbls, rest] = await Promise.all([
                (0, api_1.apiFetch)('/tables', { useStaffAuth: true }),
                (0, api_1.apiFetch)('/restaurant', { useStaffAuth: true }),
            ]);
            setTables(tbls);
            setSlug(rest.slug);
            const origin = typeof window !== 'undefined' ? window.location.origin : '';
            const universalUrl = `${origin}/r/${rest.slug}`;
            setUniversalQr(await qrcode_1.default.toDataURL(universalUrl, { width: 180 }));
            const previews = {};
            for (const t of tbls) {
                const localTableUrl = `${origin}/r/${rest.slug}/t/${t.qrToken}`;
                previews[t.id] = await qrcode_1.default.toDataURL(localTableUrl, { width: 180 });
            }
            setQrPreviews(previews);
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
    }, [router, loadTables]);
    const handleCreateTable = async (e) => {
        e.preventDefault();
        try {
            await (0, api_1.apiFetch)('/tables', {
                method: 'POST',
                useStaffAuth: true,
                body: JSON.stringify({
                    number: newNumber.trim(),
                    name: newName.trim() || undefined,
                    capacity: Number(newCapacity) || 4,
                }),
            });
            setShowAddModal(false);
            setNewNumber('');
            setNewName('');
            setNewCapacity('4');
            await loadTables();
        }
        catch (err) {
            setError(err instanceof api_1.ApiError ? err.message : 'Create table failed');
        }
    };
    const handleRegenerate = async (tableId) => {
        await (0, api_1.apiFetch)(`/tables/${tableId}/regenerate-qr`, {
            method: 'POST',
            useStaffAuth: true,
        });
        await loadTables();
    };
    const handleDownload = async (path, filename) => {
        const blob = await (0, api_1.apiDownloadBlob)(path, { useStaffAuth: true });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    };
    return (<div className="min-h-screen bg-background">
      <StaffHeader_1.StaffHeader activeRoute="admin-tables" staff={staff}/>

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-on-surface">
              Tables &amp; QR Codes
            </h1>
            <p className="text-sm text-on-surface-variant">
              Manage dining tables, unguessable QR tokens, and printable A4 sheets
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void handleDownload('/tables/qr-sheet', `${slug}-tables-qr-sheet.pdf`)} className="min-h-[44px] px-4 rounded-xl border border-outline-variant bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[18px]">
                print
              </span>
              Printable A4 QR Sheet
            </button>
            <button type="button" onClick={() => setShowAddModal(true)} className="min-h-[44px] px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[18px]">add</span>
              Add Table
            </button>
          </div>
        </div>

        {error && (<div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
            {error}
          </div>)}

        
        <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/80 shadow-sm flex flex-col sm:flex-row items-center gap-5">
          {universalQr && (<img src={universalQr} alt="Universal Restaurant QR" className="w-28 h-28 rounded-xl border border-outline-variant p-1 bg-white shrink-0"/>)}
          <div className="space-y-1 text-center sm:text-left">
            <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-semibold">
              Universal Check-In QR
            </span>
            <h2 className="font-display text-lg font-bold text-on-surface">
              Universal Restaurant QR Code
            </h2>
            <p className="text-xs text-on-surface-variant">
              Guests scanning <code className="font-mono">/r/{slug}</code> can
              enter their table number directly as a backup to table-specific QRs.
            </p>
          </div>
        </section>

        
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tables.map((table) => (<article key={table.id} className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/80 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-on-surface">
                    Table {table.number}
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    {table.name ?? 'Dining Room'} • {table.capacity} seats
                  </p>
                </div>
                {qrPreviews[table.id] && (<img src={qrPreviews[table.id]} alt={`QR Table ${table.number}`} className="w-20 h-20 rounded-lg border border-outline-variant/60 bg-white p-1"/>)}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => void handleDownload(`/tables/${table.id}/qr?format=png`, `table-${table.number}-qr.png`)} className="min-h-[40px] px-2 rounded-lg border border-outline-variant text-xs font-semibold hover:bg-surface-container">
                  PNG
                </button>
                <button type="button" onClick={() => void handleDownload(`/tables/${table.id}/qr?format=pdf`, `table-${table.number}-standee.pdf`)} className="min-h-[40px] px-2 rounded-lg border border-outline-variant text-xs font-semibold hover:bg-surface-container">
                  PDF Standee
                </button>
                <button type="button" onClick={() => void handleRegenerate(table.id)} className="min-h-[40px] px-2 rounded-lg border border-outline-variant text-xs font-semibold text-primary hover:bg-primary-fixed/40">
                  Regenerate
                </button>
              </div>
            </article>))}
        </div>
      </main>

      {showAddModal && (<div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <form onSubmit={handleCreateTable} className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant space-y-4">
            <h3 className="font-display text-lg font-bold">Add New Table</h3>
            <div className="space-y-3">
              <input type="text" required placeholder="Table Number (e.g. T11)" value={newNumber} onChange={(e) => setNewNumber(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm"/>
              <input type="text" placeholder="Area / Name (e.g. Rooftop)" value={newName} onChange={(e) => setNewName(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm"/>
              <input type="number" min={1} max={50} placeholder="Capacity" value={newCapacity} onChange={(e) => setNewCapacity(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-outline-variant text-sm"/>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="min-h-[40px] px-4 rounded-lg border border-outline-variant text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold">
                Save Table
              </button>
            </div>
          </form>
        </div>)}
    </div>);
}
//# sourceMappingURL=page.js.map