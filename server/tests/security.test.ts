/* 13 automated checks:
Passwords: the right password is accepted and a wrong one rejected,
 every hash has a new random salt, and passwords over 72 bytes are 
 refused.
Access tokens: a token works and lasts 15 minutes. Expired, forged,
 edited, unsigned, wrong-role and random-text tokens are all rejected.
Random tokens: they are long and unique, we store only their 
fingerprint, and the refresh date is exactly 30 days ahead. */


import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../src/config/env.js';
import { hashPassword, verifyPassword } from '../src/utils/password.js';
import {
    ACCESS_TOKEN_TTL_SECONDS,
    createOpaqueToken,
    hashToken,
    refreshTokenExpiry,
    signAccessToken,
    verifyAccessToken,
} from '../src/utils/tokens.js';

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { LocationModel, OrganizationModel, UserModel } from '../src/models/index.js';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb.js';

describe('TC-SEC-001: cross-tenant isolation', () => {
    const app = createApp();

    beforeAll(connectTestDb);
    beforeEach(clearTestDb);
    afterAll(disconnectTestDb);

    it('prevents Org A from reading or mutating Org B locations and ignores body orgId', async () => {
        const orgA = await OrganizationModel.create({ name: 'Org A' });
        const orgB = await OrganizationModel.create({ name: 'Org B' });

        const ownerA = await UserModel.create({
            orgId: orgA._id,
            name: 'Owner A',
            email: 'owner-a@example.com',
            passwordHash: '$2b$10$aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            role: 'owner',
            status: 'active',
        });

        const locB = await LocationModel.create({
            orgId: orgB._id,
            name: 'Org B Branch',
            timezone: 'Asia/Kolkata',
        });

        const tokenA = signAccessToken({
            userId: String(ownerA._id),
            orgId: String(orgA._id),
            role: 'owner',
        });

        // Org A cannot read Org B's location
        const getRes = await request(app)
            .get(`/api/v1/locations/${locB._id}`)
            .set('Authorization', `Bearer ${tokenA}`);
        expect([403, 404]).toContain(getRes.status);

        // Org A cannot delete Org B's location
        const delRes = await request(app)
            .delete(`/api/v1/locations/${locB._id}`)
            .set('Authorization', `Bearer ${tokenA}`);
        expect([403, 404]).toContain(delRes.status);

        // Creating a location with a forged orgId in the body still scopes to Org A
        const createRes = await request(app)
            .post('/api/v1/locations')
            .set('Authorization', `Bearer ${tokenA}`)
            .send({ name: 'Scoped To A', timezone: 'Asia/Kolkata', orgId: String(orgB._id) });
        expect([200, 201]).toContain(createRes.status);


        const created = await LocationModel.findOne({ name: 'Scoped To A' }).lean();
        expect(String(created?.orgId)).toBe(String(orgA._id));
    });
});


// Example data used in several tests below.
const payload = { userId: '65a1b2c3d4e5f60718293a4b', orgId: '65a1b2c3d4e5f60718293a4c', role: 'manager' as const };

// Helper: turn a text into the "base64url" form used inside tokens.
const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');

describe('password hashing', () => {
    it('accepts the right password and rejects a wrong one', async () => {
        const hash = await hashPassword('Correct-horse-1');
        expect(await verifyPassword('Correct-horse-1', hash)).toBe(true);
        expect(await verifyPassword('correct-horse-1', hash)).toBe(false);
    });

    it('never stores the password itself and uses a new salt each time', async () => {
        const a = await hashPassword('Same-password-1');
        const b = await hashPassword('Same-password-1');
        expect(a).not.toContain('Same-password-1');
        expect(a).not.toBe(b); // different random salt
        expect(a.startsWith('$2')).toBe(true); // bcrypt format
    });

    it('refuses passwords longer than 72 bytes (bcrypt would silently cut them)', async () => {
        const tooLong = 'é'.repeat(40); // 40 characters but 80 bytes
        await expect(hashPassword(tooLong)).rejects.toMatchObject({ status: 400 });
        expect(await verifyPassword(tooLong, await hashPassword('Short-password-1'))).toBe(false);
    });
});

describe('access tokens', () => {
    it('signs and verifies a token (round trip)', () => {
        const token = signAccessToken(payload);
        expect(verifyAccessToken(token)).toEqual(payload);
    });

    it('expires after the configured time', () => {
        const token = signAccessToken(payload);
        const { iat, exp } = jwt.decode(token) as { iat: number; exp: number };
        expect(exp - iat).toBe(ACCESS_TOKEN_TTL_SECONDS);
    });

    it('rejects an expired token', () => {
        const expired = jwt.sign({ orgId: payload.orgId, role: payload.role }, env.JWT_ACCESS_SECRET, {
            expiresIn: -10,
            issuer: 'review-defender-api',
            subject: payload.userId,
        });
        expect(() => verifyAccessToken(expired)).toThrowError(/sign in again/);
    });

    it('rejects a token signed with another secret', () => {
        const forged = jwt.sign({ orgId: payload.orgId, role: 'owner' }, 'another-secret-that-is-at-least-32-chars!!', {
            issuer: 'review-defender-api',
            subject: payload.userId,
        });
        expect(() => verifyAccessToken(forged)).toThrowError(/sign in again/);
    });

    it('rejects a token whose content was changed after signing', () => {
        const [header, , signature] = signAccessToken(payload).split('.');
        // Same signature, but the text now says the person is an owner.
        const body = b64({ sub: payload.userId, orgId: payload.orgId, role: 'owner', iss: 'review-defender-api' });
        expect(() => verifyAccessToken(`${header}.${body}.${signature}`)).toThrowError(/sign in again/);
    });

    it('rejects an unsigned token ("alg: none")', () => {
        const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: payload.userId, orgId: payload.orgId, role: 'owner' })}.`;
        expect(() => verifyAccessToken(unsigned)).toThrowError(/sign in again/);
    });

    it('rejects a correctly signed token with an unknown role or missing fields', () => {
        const options = { issuer: 'review-defender-api', subject: payload.userId };
        const badRole = jwt.sign({ orgId: payload.orgId, role: 'superuser' }, env.JWT_ACCESS_SECRET, options);
        const noOrg = jwt.sign({ role: 'staff' }, env.JWT_ACCESS_SECRET, options);
        expect(() => verifyAccessToken(badRole)).toThrowError(/sign in again/);
        expect(() => verifyAccessToken(noOrg)).toThrowError(/sign in again/);
    });

    it('rejects random text', () => {
        expect(() => verifyAccessToken('not-a-token')).toThrowError(/sign in again/);
    });
});

describe('random tokens (refresh, email links, invitations)', () => {
    it('creates a long, unique token and stores only its fingerprint', () => {
        const a = createOpaqueToken();
        const b = createOpaqueToken();
        expect(a.token.length).toBeGreaterThanOrEqual(43);
        expect(a.token).not.toBe(b.token);
        expect(a.tokenHash).toBe(hashToken(a.token)); // same text always gives the same fingerprint
        expect(a.tokenHash).toHaveLength(64);
        expect(a.tokenHash).not.toContain(a.token);
    });

    it('sets the refresh expiry 30 days ahead', () => {
        const start = new Date('2026-01-01T00:00:00Z');
        expect(refreshTokenExpiry(start).toISOString()).toBe('2026-01-31T00:00:00.000Z');
    });
});