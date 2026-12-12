"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getCustomerSession = getCustomerSession;
exports.saveCustomerSession = saveCustomerSession;
exports.getCart = getCart;
exports.saveCart = saveCart;
exports.clearCart = clearCart;
exports.getStaffAuth = getStaffAuth;
exports.saveStaffAuth = saveStaffAuth;
exports.clearStaffAuth = clearStaffAuth;
exports.formatInr = formatInr;
const SESSION_PREFIX = 'dinein_session:';
const CART_PREFIX = 'dinein_cart:';
const STAFF_AUTH_KEY = 'dinein_staff_auth';
function getCustomerSession(slug, qrToken) {
    if (typeof window === 'undefined')
        return null;
    try {
        const raw = window.localStorage.getItem(`${SESSION_PREFIX}${slug}:${qrToken}`);
        return raw ? JSON.parse(raw) : null;
    }
    catch {
        return null;
    }
}
function saveCustomerSession(session) {
    if (typeof window === 'undefined')
        return;
    window.localStorage.setItem(`${SESSION_PREFIX}${session.slug}:${session.qrToken}`, JSON.stringify(session));
}
function getCart(slug, qrToken) {
    if (typeof window === 'undefined')
        return [];
    try {
        const raw = window.localStorage.getItem(`${CART_PREFIX}${slug}:${qrToken}`);
        return raw ? JSON.parse(raw) : [];
    }
    catch {
        return [];
    }
}
function saveCart(slug, qrToken, items) {
    if (typeof window === 'undefined')
        return;
    window.localStorage.setItem(`${CART_PREFIX}${slug}:${qrToken}`, JSON.stringify(items));
}
function clearCart(slug, qrToken) {
    if (typeof window === 'undefined')
        return;
    window.localStorage.removeItem(`${CART_PREFIX}${slug}:${qrToken}`);
}
function getStaffAuth() {
    if (typeof window === 'undefined')
        return null;
    try {
        const raw = window.localStorage.getItem(STAFF_AUTH_KEY);
        return raw ? JSON.parse(raw) : null;
    }
    catch {
        return null;
    }
}
function saveStaffAuth(auth) {
    if (typeof window === 'undefined')
        return;
    window.localStorage.setItem(STAFF_AUTH_KEY, JSON.stringify(auth));
}
function clearStaffAuth() {
    if (typeof window === 'undefined')
        return;
    window.localStorage.removeItem(STAFF_AUTH_KEY);
}
function formatInr(amount) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
    }).format(amount);
}
//# sourceMappingURL=storage.js.map