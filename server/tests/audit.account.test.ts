/* 4 tests with real requests and a real database. They check that:
the sign-up is logged with the new owner as the actor;
the confirmation and the password reset are logged in order;
no password and no token ever appears in the log;
failed attempts, ordinary sign-ins and requests for a reset link write 
nothing. */

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { AuditLogModel, UserModel } from '../src/models/index.js';
import { clearTestOutbox, getTestOutbox } from '../src/services/email.service.js';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb.js';

// Talking to a database takes longer than the other tests, so we allow more time.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const app = createApp();

const signup = {
    name: 'Priya Sharma',
    email: 'priya@glowsalon.test',
    password: 'Correct-horse-1',
    organizationName: 'Glow Salon',
};

beforeAll(connectTestDb);
beforeEach(async () => {
    await clearTestDb();
    clearTestOutbox();
});
afterAll(disconnectTestDb);

// Reads the secret token out of the link inside the newest email.
function lastEmailToken(): string {
    const message = getTestOutbox().at(-1)!;
    return new URL(message.text.match(/https?:\/\/\S+/)![0]).searchParams.get('token')!;
}

describe('audit log: accounts', () => {
    it('records the sign-up of a new business and its owner', async () => {
        const res = await request(app).post('/api/v1/auth/register').send(signup);
        expect(res.status).toBe(201);

        const entries = await AuditLogModel.find({});
        expect(entries).toHaveLength(1);
        expect(entries[0].action).toBe('user.registered');
        expect(String(entries[0].orgId)).toBe(res.body.user.orgId);
        expect(String(entries[0].actorId)).toBe(res.body.user.id);
        expect(entries[0].entity).toBe('user');
        expect(entries[0].ip).toBeTruthy();
    });

    it('records the email confirmation and the password reset, with the person as the actor', async () => {
        const res = await request(app).post('/api/v1/auth/register').send(signup);
        const userId = res.body.user.id;

        await request(app).post('/api/v1/auth/verify-email').send({ token: lastEmailToken() });
        await request(app).post('/api/v1/auth/forgot-password').send({ email: signup.email });
        const resetToken = lastEmailToken();
        const reset = await request(app).post('/api/v1/auth/reset-password').send({ token: resetToken, password: 'Brand-new-pass-1' });
        expect(reset.status).toBe(204);

        const entries = await AuditLogModel.find({}).sort({ createdAt: 1 });
        expect(entries.map((e) => e.action)).toEqual(['user.registered', 'email.verified', 'password.reset']);
        for (const entry of entries) expect(String(entry.actorId)).toBe(userId);

        // Nothing secret is saved in the log: no password, no token.
        const text = JSON.stringify(entries);
        expect(text).not.toContain('Brand-new-pass-1');
        expect(text).not.toContain('Correct-horse-1');
        expect(text).not.toContain(resetToken);
    });

    it('writes nothing for failed attempts', async () => {
        await request(app).post('/api/v1/auth/register').send(signup);
        const registered = await AuditLogModel.countDocuments();

        const duplicate = await request(app).post('/api/v1/auth/register').send({ ...signup, organizationName: 'Second Salon' });
        const badVerify = await request(app).post('/api/v1/auth/verify-email').send({ token: 'made-up-token' });
        const badReset = await request(app).post('/api/v1/auth/reset-password').send({ token: 'made-up-token', password: 'Brand-new-pass-1' });
        const weakReset = await request(app).post('/api/v1/auth/reset-password').send({ token: 'made-up-token', password: 'short' });
        expect([duplicate.status, badVerify.status, badReset.status, weakReset.status]).toEqual([409, 400, 400, 400]);
        expect(await AuditLogModel.countDocuments()).toBe(registered);
    });

    it('does not log ordinary sign-ins or requests for a reset link', async () => {
        await request(app).post('/api/v1/auth/register').send(signup);
        const before = await AuditLogModel.countDocuments();
        await request(app).post('/api/v1/auth/login').send({ email: signup.email, password: signup.password });
        await request(app).post('/api/v1/auth/forgot-password').send({ email: signup.email });
        expect(await AuditLogModel.countDocuments()).toBe(before);
        expect(await UserModel.countDocuments()).toBe(1);
    });
});