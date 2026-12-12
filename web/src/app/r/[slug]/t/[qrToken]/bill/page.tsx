'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { CustomerHeader } from '@/components/CustomerHeader';
import { API_BASE_URL, ApiError, apiDownloadBlob, apiFetch } from '@/lib/api';
import {
  formatInr,
  getCustomerSession,
  type StoredCustomerSession,
} from '@/lib/storage';
import type { BillResponse } from '@/lib/types';

export default function CustomerBillPage() {
  const params = useParams<{ slug: string; qrToken: string }>();
  const { slug, qrToken } = params;

  const [session, setSession] = useState<StoredCustomerSession | null>(null);
  const [bill, setBill] = useState<BillResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);
  const [waResult, setWaResult] = useState<{
    waMeUrl: string;
    pdfDownloadUrl: string;
    status: string;
  } | null>(null);
  const [waMessage, setWaMessage] = useState<string | null>(null);

  const loadBill = useCallback(async (sess: StoredCustomerSession) => {
    try {
      const data = await apiFetch<BillResponse>(
        `/sessions/${sess.sessionId}/bill`,
        { sessionToken: sess.sessionToken },
      );
      setBill(data);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load bill');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const sess = getCustomerSession(slug, qrToken);
    if (!sess) {
      setLoading(false);
      setError('No active session found. Please scan your table QR.');
      return;
    }
    setSession(sess);
    void loadBill(sess);

    const es = new EventSource(
      `${API_BASE_URL}/sessions/${sess.sessionId}/events?token=${encodeURIComponent(sess.sessionToken)}`,
    );
    const refresh = () => void loadBill(sess);
    es.addEventListener('bill.updated', refresh);
    es.addEventListener('session.updated', refresh);

    return () => es.close();
  }, [slug, qrToken, loadBill]);

  const handleDownloadPdf = async () => {
    if (!session) return;
    try {
      const blob = await apiDownloadBlob(
        `/sessions/${session.sessionId}/bill/pdf`,
        { sessionToken: session.sessionToken },
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = bill?.invoiceNumber
        ? `invoice-${bill.invoiceNumber.replace('/', '-')}.pdf`
        : `bill-table-${session.tableNumber}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'PDF download failed');
    }
  };

  const handleSendWhatsapp = async () => {
    if (!session) return;
    setWaMessage(null);
    setError(null);
    if (!phone.trim() || !consent) {
      setWaMessage(
        'Please enter your mobile number and tick the consent checkbox.',
      );
      return;
    }

    setSendingWa(true);
    try {
      await apiFetch(`/sessions/${session.sessionId}/phone`, {
        method: 'POST',
        sessionToken: session.sessionToken,
        body: JSON.stringify({ phone: phone.trim(), whatsappConsent: true }),
      });

      const res = await apiFetch<{
        waMeUrl: string;
        pdfDownloadUrl: string;
        status: string;
      }>(`/sessions/${session.sessionId}/send-bill-whatsapp`, {
        method: 'POST',
        sessionToken: session.sessionToken,
      });
      setWaResult(res);
      setWaMessage('Bill queued for WhatsApp delivery!');
    } catch (err) {
      setWaMessage(
        err instanceof ApiError
          ? err.message
          : 'Could not send bill to WhatsApp',
      );
    } finally {
      setSendingWa(false);
    }
  };

  const handleDeletePhone = async () => {
    if (!session) return;
    try {
      await apiFetch(`/sessions/${session.sessionId}/phone`, {
        method: 'DELETE',
        sessionToken: session.sessionToken,
      });
      setPhone('');
      setConsent(false);
      setWaResult(null);
      setWaMessage('Your phone number has been deleted per DPDP Act 2023.');
    } catch (err) {
      setWaMessage(
        err instanceof ApiError ? err.message : 'Failed to delete phone data',
      );
    }
  };

  const isPaid = bill?.status === 'paid' || bill?.status === 'closed';

  return (
    <div className="min-h-screen bg-background pb-16">
      <CustomerHeader
        slug={slug}
        qrToken={qrToken}
        title={`Your Bill${session ? ` • Table ${session.tableNumber}` : ''}`}
        subtitle={bill?.restaurant.name ?? session?.restaurantName}
        activeTab="bill"
      />

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        {loading ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant text-center text-sm text-on-surface-variant">
            Calculating bill...
          </div>
        ) : error || !bill ? (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
            {error ?? 'Bill not available yet'}
          </div>
        ) : (
          <>
            {/* Counter Payment Banner */}
            <section
              className={`rounded-2xl p-4 shadow-sm flex items-center gap-3.5 ${
                isPaid
                  ? 'bg-secondary-fixed text-on-secondary-fixed'
                  : 'bg-primary-fixed text-on-primary-fixed'
              }`}
            >
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  isPaid
                    ? 'bg-secondary text-on-secondary'
                    : 'bg-primary text-on-primary'
                }`}
              >
                <span className="material-symbols-outlined">
                  {isPaid ? 'verified' : 'point_of_sale'}
                </span>
              </div>
              <div className="flex-1">
                <p className="font-display text-base font-bold">
                  {isPaid
                    ? 'Bill Paid — Thank You!'
                    : 'Please pay at the counter'}
                </p>
                <p className="text-xs mt-0.5 opacity-90">
                  {bill.invoiceNumber
                    ? `Invoice #${bill.invoiceNumber}`
                    : `Show Table ${bill.tableLabel} at the counter when paying (Cash / UPI / Card)`}
                </p>
              </div>
            </section>

            {/* Restaurant GSTIN & FSSAI */}
            <section className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/70 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-on-surface">
                    {bill.restaurant.name}
                  </h2>
                  {bill.restaurant.address && (
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      {bill.restaurant.address}
                    </p>
                  )}
                </div>
                {bill.invoiceNumber && (
                  <span className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant text-xs font-semibold tabular-nums shrink-0">
                    {bill.invoiceNumber}
                  </span>
                )}
              </div>

              <div className="pt-3 border-t border-outline-variant/50 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-outline block font-semibold">GSTIN</span>
                  <span className="tabular-nums font-medium text-on-surface">
                    {bill.restaurant.gstin ?? 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-outline block font-semibold">FSSAI</span>
                  <span className="tabular-nums font-medium text-on-surface">
                    {bill.restaurant.fssaiNumber ?? 'N/A'}
                  </span>
                </div>
              </div>
            </section>

            {/* Itemised Bill */}
            <section className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/70 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-on-surface">
                  Itemised Bill
                </h2>
                <span className="text-xs font-semibold text-on-surface-variant">
                  {bill.items.reduce((s, i) => s + i.quantity, 0)} items
                </span>
              </div>

              {bill.items.length === 0 ? (
                <p className="text-sm text-on-surface-variant py-2">
                  No accepted items on your bill yet.
                </p>
              ) : (
                <ul className="divide-y divide-outline-variant/40">
                  {bill.items.map((item) => (
                    <li
                      key={item.orderItemId}
                      className="py-2.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <span className="inline-block text-xs font-semibold text-primary bg-primary-fixed/60 px-2 py-0.5 rounded tabular-nums mr-2">
                          {item.quantity}×
                        </span>
                        <span className="text-sm text-on-surface font-medium">
                          {item.itemName}
                          {item.variantName ? ` (${item.variantName})` : ''}
                        </span>
                        {item.addonNames.length > 0 && (
                          <p className="text-xs text-on-surface-variant ml-8">
                            + {item.addonNames.join(', ')}
                          </p>
                        )}
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-on-surface shrink-0">
                        {formatInr(item.lineTotal)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="pt-3 border-t border-outline-variant/60 space-y-1.5 text-sm">
                <div className="flex justify-between text-on-surface-variant">
                  <span>
                    {bill.pricesIncludeTax
                      ? 'Taxable Subtotal (Excl. GST)'
                      : 'Subtotal'}
                  </span>
                  <span className="tabular-nums text-on-surface">
                    {formatInr(bill.subtotal)}
                  </span>
                </div>
                {bill.discount > 0 && (
                  <div className="flex justify-between text-secondary font-medium">
                    <span>
                      Discount
                      {bill.discountReason ? ` (${bill.discountReason})` : ''}
                    </span>
                    <span className="tabular-nums">
                      -{formatInr(bill.discount)}
                    </span>
                  </div>
                )}
                {bill.serviceCharge > 0 && (
                  <div className="flex justify-between text-on-surface-variant">
                    <span>Service Charge</span>
                    <span className="tabular-nums text-on-surface">
                      {formatInr(bill.serviceCharge)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-on-surface-variant">
                  <span>CGST</span>
                  <span className="tabular-nums text-on-surface">
                    {formatInr(bill.cgst)}
                  </span>
                </div>
                <div className="flex justify-between text-on-surface-variant">
                  <span>SGST</span>
                  <span className="tabular-nums text-on-surface">
                    {formatInr(bill.sgst)}
                  </span>
                </div>
                {bill.roundOff !== 0 && (
                  <div className="flex justify-between text-on-surface-variant text-xs">
                    <span>Round Off</span>
                    <span className="tabular-nums">
                      {bill.roundOff > 0 ? '+' : ''}
                      {formatInr(bill.roundOff)}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-outline-variant flex items-center justify-between">
                <span className="font-display text-base font-bold text-on-surface">
                  Grand Total
                </span>
                <span className="font-display text-xl font-bold text-primary tabular-nums">
                  {formatInr(bill.total)}
                </span>
              </div>
            </section>

            {/* Digital Bill (WhatsApp + PDF) */}
            <section className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/70 shadow-sm space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-on-surface">
                  Get Your Digital Bill
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Receive your itemised PDF bill on WhatsApp or download it directly.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="wa-phone"
                    className="block text-xs font-semibold text-on-surface mb-1.5"
                  >
                    WhatsApp Mobile Number (India)
                  </label>
                  <input
                    id="wa-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 9876543210 or +919876543210"
                    className="w-full h-12 px-3.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-on-surface-variant cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary"
                  />
                  <span>
                    I consent to sharing my phone number solely to receive my
                    bill PDF on WhatsApp (DPDP Act 2023; no marketing messages).
                  </span>
                </label>

                {waMessage && (
                  <p className="text-xs font-medium text-on-surface bg-surface-container rounded-lg px-3 py-2">
                    {waMessage}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={sendingWa || bill.items.length === 0}
                    onClick={handleSendWhatsapp}
                    className="min-h-[48px] px-4 rounded-xl bg-secondary hover:opacity-95 disabled:opacity-50 text-on-secondary font-semibold text-sm flex items-center justify-center gap-2 transition-opacity"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      chat
                    </span>
                    {sendingWa ? 'Sending...' : 'Send to WhatsApp'}
                  </button>

                  <button
                    type="button"
                    disabled={bill.items.length === 0}
                    onClick={handleDownloadPdf}
                    className="min-h-[48px] px-4 rounded-xl border border-outline-variant bg-surface-container-lowest hover:bg-surface-container text-on-surface font-semibold text-sm flex items-center justify-center gap-2"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      download
                    </span>
                    Download PDF
                  </button>
                </div>

                {waResult && (
                  <div className="pt-2 border-t border-outline-variant/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <a
                      href={waResult.waMeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-secondary underline"
                    >
                      Open in WhatsApp (wa.me fallback) →
                    </a>
                    <button
                      type="button"
                      onClick={handleDeletePhone}
                      className="text-error font-semibold hover:underline"
                    >
                      Delete my phone data
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* Review CTA once paid */}
            {isPaid && (
              <Link
                href={`/r/${slug}/t/${qrToken}/review`}
                className="w-full min-h-[52px] rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">
                  star
                </span>
                Rate Your Dining Experience →
              </Link>
            )}
          </>
        )}
      </main>
    </div>
  );
}
