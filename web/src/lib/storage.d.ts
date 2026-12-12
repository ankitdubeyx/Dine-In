import type { CartItem, StaffProfile } from './types';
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
export declare function getCustomerSession(slug: string, qrToken: string): StoredCustomerSession | null;
export declare function saveCustomerSession(session: StoredCustomerSession): void;
export declare function getCart(slug: string, qrToken: string): CartItem[];
export declare function saveCart(slug: string, qrToken: string, items: CartItem[]): void;
export declare function clearCart(slug: string, qrToken: string): void;
export declare function getStaffAuth(): StoredStaffAuth | null;
export declare function saveStaffAuth(auth: StoredStaffAuth): void;
export declare function clearStaffAuth(): void;
export declare function formatInr(amount: number): string;
