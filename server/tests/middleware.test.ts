/* 11 automated checks that use real requests against a tiny test app:
Login check: no token, a bad token, a wrong scheme and an 
empty Bearer header are all rejected. A good token works from the 
header and from the cookie.
Roles: an allowed role gets in, another role gets 403, and the 
guard refuses to run if authenticate was forgotten.
Tenant helpers: a different orgId sneaked in by the caller is 
replaced by the one from the token.
Rate limiter: it blocks after the limit with the standard 
error shape, and it can ignore successful requests so 
that only failed logins are counted. */


import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ACCESS_COOKIE_NAME, authenticate, getAuth } from '../src/middleware/authenticate.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createLimiter } from '../src/middleware/rateLimit.js';
import { requireRole } from '../src/middleware/requireRole.js';
import { tenantData, tenantFilter } from '../src/middleware/tenant.js';
import { signAccessToken } from '../src/utils/tokens.js';

// Example people used in the tests below.
const ORG_A = '65a1b2c3d4e5f60718293a4c';
const ORG_B = '65a1b2c3d4e5f60718293a4d';
const owner = signAccessToken({ userId: '65a1b2c3d4e5f60718293a01', orgId: ORG_A, role: 'owner' });
const manager = signAccessToken({ userId: '65a1b2c3d4e5f60718293a02', orgId: ORG_A, role: 'manager' });

// A tiny app that uses our middleware, so we can test it with real requests.
function makeApp() {
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.get('/me', authenticate, (req, res) => res.json(getAuth(req)));
    app.get('/owner-only', authenticate, requireRole('owner'), (_req, res) => res.json({ ok: true }));
    app.get('/staff-or-manager', authenticate, requireRole('manager', 'staff'), (_req, res) => res.json({ ok: true }));
    // Forgot "authenticate" on purpose: requireRole must refuse instead of letting the request in.
    app.get('/misconfigured', requireRole('owner'), (_req, res) => res.json({ ok: true }));
    // Shows what the tenant helpers produce, even when the caller tries to sneak in another orgId.
    app.post('/scope', authenticate, (req, res) => {
        res.json({
            filter: tenantFilter(req, { status: 'active', orgId: ORG_B }),
            data: tenantData(req, { name: 'Main', orgId: ORG_B }),
        });
    });
    app.use(errorHandler);
    return app;
}

describe('authenticate', () => {
    it('rejects a request without a token (401, standard error shape)', async () => {
        const res = await request(makeApp()).get('/me');
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('accepts a Bearer token in the Authorization header', async () => {
        const res = await request(makeApp()).get('/me').set('Authorization', `Bearer ${owner}`);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ userId: '65a1b2c3d4e5f60718293a01', orgId: ORG_A, role: 'owner' });
    });

    it('accepts the token from the httpOnly cookie used by the website', async () => {
        const res = await request(makeApp()).get('/me').set('Cookie', `${ACCESS_COOKIE_NAME}=${manager}`);
        expect(res.status).toBe(200);
        expect(res.body.role).toBe('manager');
    });

    it('rejects a bad token, a wrong scheme and an empty Bearer header', async () => {
        const app = makeApp();
        expect((await request(app).get('/me').set('Authorization', 'Bearer not-a-token')).status).toBe(401);
        expect((await request(app).get('/me').set('Authorization', `Basic ${owner}`)).status).toBe(401);
        expect((await request(app).get('/me').set('Authorization', 'Bearer ')).status).toBe(401);
    });
});

describe('requireRole', () => {
    it('lets an allowed role in', async () => {
        const res = await request(makeApp()).get('/owner-only').set('Authorization', `Bearer ${owner}`);
        expect(res.status).toBe(200);
    });

    it('blocks a role that is not allowed (403 forbidden)', async () => {
        const res = await request(makeApp()).get('/owner-only').set('Authorization', `Bearer ${manager}`);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('accepts any of several allowed roles and blocks the owner here', async () => {
        const app = makeApp();
        expect((await request(app).get('/staff-or-manager').set('Authorization', `Bearer ${manager}`)).status).toBe(200);
        expect((await request(app).get('/staff-or-manager').set('Authorization', `Bearer ${owner}`)).status).toBe(403);
    });

    it('refuses to run when authenticate was forgotten', async () => {
        const res = await request(makeApp()).get('/misconfigured');
        expect(res.status).toBe(401);
    });
});

describe('tenant helpers', () => {
    it('always use the orgId from the token, never one supplied by the caller', async () => {
        const res = await request(makeApp()).post('/scope').set('Authorization', `Bearer ${owner}`).send({ orgId: ORG_B });
        expect(res.status).toBe(200);
        expect(res.body.filter).toEqual({ status: 'active', orgId: ORG_A });
        expect(res.body.data).toEqual({ name: 'Main', orgId: ORG_A });
    });
});

describe('rate limiter', () => {
    it('blocks the request after the limit and answers with the standard error shape (429)', async () => {
        const app = express();
        app.get('/try', createLimiter({ windowMs: 60_000, limit: 2 }), (_req, res) => res.json({ ok: true }));
        app.use(errorHandler);
        expect((await request(app).get('/try')).status).toBe(200);
        expect((await request(app).get('/try')).status).toBe(200);
        const blocked = await request(app).get('/try');
        expect(blocked.status).toBe(429);
        expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
    });

    it('can ignore successful requests so only failed logins are counted', async () => {
        const app = express();
        const limiter = createLimiter({ windowMs: 60_000, limit: 2, skipSuccessfulRequests: true });
        // Pretend login: succeeds when the header x-ok is sent, fails (401) otherwise.
        app.get('/login', limiter, (req, res) => {
            if (req.headers['x-ok']) return res.json({ ok: true });
            res.status(401).json({ ok: false });
        });
        app.use(errorHandler);
        for (let i = 0; i < 4; i++) expect((await request(app).get('/login').set('x-ok', '1')).status).toBe(200);
        expect((await request(app).get('/login')).status).toBe(401);
        expect((await request(app).get('/login')).status).toBe(401);
        expect((await request(app).get('/login')).status).toBe(429);
    });
});