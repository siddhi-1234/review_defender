/* Two automated tests. One checks that health returns a valid body 
(503 when there is no database). The other checks that 
unknown URLs return our standard 404 error shape. */

import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from '@rd/shared';
import { createApp } from '../src/app.js';

describe('GET /api/v1/health', () => {
    it('returns a valid health body (degraded without a database)', async () => {
        const res = await request(createApp()).get('/api/v1/health');
        expect(res.status).toBe(503);
        expect(healthResponseSchema.safeParse(res.body).success).toBe(true);
        expect(res.headers['x-request-id']).toBeTruthy();
    });
});

describe('unknown routes', () => {
    it('return the standard error shape', async () => {
        const res = await request(createApp()).get('/api/v1/nope');
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
        expect(res.body.error.message).toBeTruthy();
    });
});