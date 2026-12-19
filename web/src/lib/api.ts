import {
  clearStaffAuth,
  getStaffAuth,
  saveStaffAuth,
} from './storage';
import type { StaffProfile } from './types';

export const API_BASE_URL =
  (
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    (typeof window !== 'undefined' && window.location.hostname !== 'localhost'
      ? 'https://mogal-mangalam-api.onrender.com/api/v1'
      : 'http://localhost:3000/api/v1')
  ).replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface FetchOptions extends RequestInit {
  sessionToken?: string;
  useStaffAuth?: boolean;
  idempotencyKey?: string;
}

async function refreshStaffToken(): Promise<string | null> {
  const auth = getStaffAuth();
  if (!auth?.refreshToken) return null;

  const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: auth.refreshToken }),
  });

  if (!res.ok) {
    clearStaffAuth();
    return null;
  }

  const data = (await res.json()) as {
    accessToken: string;
    refreshToken: string;
    staff: StaffProfile;
  };
  saveStaffAuth(data);
  return data.accessToken;
}

export async function apiFetch<T>(
  path: string,
  options: FetchOptions = {},
): Promise<T> {
  const {
    sessionToken,
    useStaffAuth,
    idempotencyKey,
    headers: customHeaders,
    ...rest
  } = options;

  const buildHeaders = (tokenOverride?: string): Record<string, string> => {
    const hdrs: Record<string, string> = {};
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
      const token = tokenOverride ?? getStaffAuth()?.accessToken;
      if (token) {
        hdrs['Authorization'] = `Bearer ${token}`;
      }
    }
    return {
      ...hdrs,
      ...(customHeaders as Record<string, string> | undefined),
    };
  };

  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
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
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (contentType.includes('application/json')) {
      const body = (await response.json().catch(() => null)) as {
        message?: string | string[];
      } | null;
      if (body?.message) {
        message = Array.isArray(body.message)
          ? body.message.join(', ')
          : body.message;
      }
    }
    throw new ApiError(response.status, message);
  }

  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }

  return (await response.text()) as unknown as T;
}

export async function apiDownloadBlob(
  path: string,
  options: { sessionToken?: string; useStaffAuth?: boolean } = {},
): Promise<Blob> {
  const headers: Record<string, string> = {};
  if (options.sessionToken) {
    headers['X-Session-Token'] = options.sessionToken;
  }
  if (options.useStaffAuth) {
    const token = getStaffAuth()?.accessToken;
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new ApiError(res.status, `Download failed (${res.status})`);
  }
  return res.blob();
}
