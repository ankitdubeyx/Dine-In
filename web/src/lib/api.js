"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiError = exports.API_BASE_URL = void 0;
exports.apiFetch = apiFetch;
exports.apiDownloadBlob = apiDownloadBlob;
const storage_1 = require("./storage");
exports.API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ||
    'http://localhost:3000/api/v1';
class ApiError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
        this.name = 'ApiError';
    }
}
exports.ApiError = ApiError;
async function refreshStaffToken() {
    const auth = (0, storage_1.getStaffAuth)();
    if (!auth?.refreshToken)
        return null;
    const res = await fetch(`${exports.API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: auth.refreshToken }),
    });
    if (!res.ok) {
        (0, storage_1.clearStaffAuth)();
        return null;
    }
    const data = (await res.json());
    (0, storage_1.saveStaffAuth)(data);
    return data.accessToken;
}
async function apiFetch(path, options = {}) {
    const { sessionToken, useStaffAuth, idempotencyKey, headers: customHeaders, ...rest } = options;
    const buildHeaders = (tokenOverride) => {
        const hdrs = {};
        if (rest.body && !(rest.body instanceof FormData)) {
            hdrs['Content-Type'] = 'application/json';
        }
        if (sessionToken) {
            hdrs['X-Session-Token'] = sessionToken;
        }
        if (idempotencyKey) {
            hdrs['Idempotency-Key'] = idempotencyKey;
        }
        if (useStaffAuth) {
            const token = tokenOverride ?? (0, storage_1.getStaffAuth)()?.accessToken;
            if (token) {
                hdrs['Authorization'] = `Bearer ${token}`;
            }
        }
        return {
            ...hdrs,
            ...customHeaders,
        };
    };
    const url = `${exports.API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
    let response = await fetch(url, {
        ...rest,
        headers: buildHeaders(),
    });
    if (response.status === 401 && useStaffAuth) {
        const newAccessToken = await refreshStaffToken();
        if (newAccessToken) {
            response = await fetch(url, {
                ...rest,
                headers: buildHeaders(newAccessToken),
            });
        }
    }
    if (response.status === 204) {
        return undefined;
    }
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok) {
        let message = `Request failed (${response.status})`;
        if (contentType.includes('application/json')) {
            const body = (await response.json().catch(() => null));
            if (body?.message) {
                message = Array.isArray(body.message)
                    ? body.message.join(', ')
                    : body.message;
            }
        }
        throw new ApiError(response.status, message);
    }
    if (contentType.includes('application/json')) {
        return (await response.json());
    }
    return (await response.text());
}
async function apiDownloadBlob(path, options = {}) {
    const headers = {};
    if (options.sessionToken) {
        headers['X-Session-Token'] = options.sessionToken;
    }
    if (options.useStaffAuth) {
        const token = (0, storage_1.getStaffAuth)()?.accessToken;
        if (token)
            headers['Authorization'] = `Bearer ${token}`;
    }
    const url = `${exports.API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
        throw new ApiError(res.status, `Download failed (${res.status})`);
    }
    return res.blob();
}
//# sourceMappingURL=api.js.map