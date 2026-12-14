import { z } from 'zod';

export const ROLES = ['owner', 'manager', 'staff'] as const;
export type Role = (typeof ROLES)[number];

/** Every API error uses this shape, so web and mobile clients handle errors the same way. */
export interface ApiErrorBody {
    error: {
        code: string;
        message: string;
        details?: unknown;
        requestId?: string;
    };
}

export const healthResponseSchema = z.object({
    status: z.enum(['ok', 'degraded']),
    service: z.string(),
    version: z.string(),
    uptimeSeconds: z.number(),
    database: z.enum(['connected', 'disconnected']),
    time: z.string(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export interface Paginated<T> {
    items: T[];
    page: number;
    pageSize: number;
    total: number;
}