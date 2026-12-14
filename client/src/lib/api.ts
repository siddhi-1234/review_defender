import type { ApiErrorBody } from '@rd/shared';

// Address of our Express API. It comes from client/.env.local; the second value is a fallback for development.
const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Error thrown for any non-2xx API response; carries the standard error body. */
export class ApiError extends Error {
    constructor(
        public status: number, // HTTP status, e.g. 404 (0 means the server could not be reached)
        public code: string, // short machine-readable code, e.g. 'NOT_FOUND'
        message: string, // readable message we can show to the user
        public details?: unknown, // extra info, such as which form fields are invalid
    ) {
        super(message);
    }
}

// The one function the whole website uses to call our API.
// Example: const health = await api<HealthResponse>('/health');
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
        res = await fetch(`${BASE}/api/v1${path}`, {
            ...init,
            credentials: 'include', // send cookies (needed for login in M1)
            headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
        });
    } catch {
        // fetch itself failed: server is off or the internet is down.
        throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection.');
    }

    // Some replies have no body, so read as text first and only parse when there is text.
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;

    // Treat non-2xx as an error, EXCEPT the health check: it answers 503 with a valid body when the
    // database is down, and the dashboard wants to read that body instead of failing.
    if (!res.ok && !(data && 'database' in data)) {
        const err = (data as ApiErrorBody | null)?.error;
        throw new ApiError(res.status, err?.code ?? 'UNKNOWN', err?.message ?? 'Request failed.', err?.details);
    }
    return data as T;
}