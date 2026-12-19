import type { CartItem, StaffProfile, StaffRole } from './types';

export interface StoredCustomerSession {
  sessionId: string;
  sessionToken: string;
  tableId: string;
  tableNumber: string;
  restaurantId: string;
  restaurantName: string;
  slug: string;
  qrToken: string;
}

export interface StoredStaffAuth {
  accessToken: string;
  refreshToken: string;
  staff: StaffProfile;
}

const SESSION_PREFIX = 'dinein_session:';
const CART_PREFIX = 'dinein_cart:';
const STAFF_AUTH_KEY = 'dinein_staff_auth';

export function getCustomerSession(
  slug: string,
  qrToken: string,
): StoredCustomerSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${SESSION_PREFIX}${slug}:${qrToken}`);
    return raw ? (JSON.parse(raw) as StoredCustomerSession) : null;
  } catch {
    return null;
  }
}

export function saveCustomerSession(session: StoredCustomerSession): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(
    `${SESSION_PREFIX}${session.slug}:${session.qrToken}`,
    JSON.stringify(session),
  );
}

export function getCart(slug: string, qrToken: string): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${CART_PREFIX}${slug}:${qrToken}`);
    return raw ? (JSON.parse(raw) as CartItem[]) : [];
  } catch {
    return [];
  }
}

export function saveCart(
  slug: string,
  qrToken: string,
  items: CartItem[],
): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(
    `${CART_PREFIX}${slug}:${qrToken}`,
    JSON.stringify(items),
  );
}

export function clearCart(slug: string, qrToken: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(`${CART_PREFIX}${slug}:${qrToken}`);
}

export function getStaffAuth(): StoredStaffAuth | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STAFF_AUTH_KEY);
    return raw ? (JSON.parse(raw) as StoredStaffAuth) : null;
  } catch {
    return null;
  }
}

export function saveStaffAuth(auth: StoredStaffAuth): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.setItem(STAFF_AUTH_KEY, JSON.stringify(auth));
}

export function clearStaffAuth(): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(STAFF_AUTH_KEY);
}

export function getLoginPathForRole(role?: StaffRole | null): string {
  if (role === 'kitchen') return '/kitchen/login';
  if (role === 'owner' || role === 'manager') return '/admin/login';
  return '/staff/login';
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
