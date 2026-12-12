export declare const API_BASE_URL: string;
export declare class ApiError extends Error {
    readonly status: number;
    constructor(status: number, message: string);
}
interface FetchOptions extends RequestInit {
    sessionToken?: string;
    useStaffAuth?: boolean;
    idempotencyKey?: string;
}
export declare function apiFetch<T>(path: string, options?: FetchOptions): Promise<T>;
export declare function apiDownloadBlob(path: string, options?: {
    sessionToken?: string;
    useStaffAuth?: boolean;
}): Promise<Blob>;
export {};
