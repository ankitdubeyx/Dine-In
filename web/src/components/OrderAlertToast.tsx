'use client';

export interface OrderPopupAlert {
  id: string;
  tableNumber?: string | null;
  roundNumber?: number;
  placedBy?: string;
}

interface OrderAlertToastProps {
  alerts: OrderPopupAlert[];
  onDismiss: (id: string) => void;
}

export function OrderAlertToast({ alerts, onDismiss }: OrderAlertToastProps) {
  if (alerts.length === 0) return null;

  return (
    <div
      className="fixed top-4 right-4 z-[60] max-w-sm w-[calc(100%-2rem)] space-y-2 pointer-events-none"
      role="status"
      aria-live="assertive"
    >
      {alerts.map((alert) => (
        <div
          key={alert.id}
          className="pointer-events-auto bg-surface-container-lowest border-2 border-primary rounded-2xl p-4 shadow-xl flex items-start gap-3 animate-in fade-in slide-in-from-top-2"
        >
          <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">
              notifications_active
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-display text-sm font-bold text-on-surface">
              New Order Placed{alert.tableNumber ? ` • Table ${alert.tableNumber}` : ''}
            </p>
            <p className="text-xs text-on-surface-variant mt-0.5">
              {alert.roundNumber ? `Round #${alert.roundNumber}` : 'Incoming order'}
              {alert.placedBy === 'staff' ? ' (Staff)' : ' (Customer QR)'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(alert.id)}
            className="w-7 h-7 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-on-surface flex items-center justify-center shrink-0"
            aria-label="Dismiss notification"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      ))}
    </div>
  );
}
