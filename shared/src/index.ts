import { z } from 'zod';

// Everything the server and the website share is exported from this one file.
// Other packages import from '@rd/shared' and never from the individual files.
// ROLES and Role now live in roles.ts, so they are no longer defined here.
export * from './common';
export * from './roles';
export * from './auth';
export * from './location';
export * from './invite';
export * from './audit';
export * from './customer';


/** Every API error uses this shape, so web and mobile clients handle errors the same way. */
export interface ApiErrorBody {
    error: {
        code: string;
        message: string;
        details?: unknown;
        requestId?: string;
    };
}

// The reply of the health check (GET /api/v1/health).
export const healthResponseSchema = z.object({
    status: z.enum(['ok', 'degraded']),
    service: z.string(),
    version: z.string(),
    uptimeSeconds: z.number(),
    database: z.enum(['connected', 'disconnected']),
    time: z.string(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

// The shape of every list the server returns, split into pages.
export interface Paginated<T> {
    items: T[];
    page: number;
    pageSize: number;
    total: number;
}