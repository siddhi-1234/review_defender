/* 14 tests with real requests and a real database:
Confirm email: the email arrives at sign-up and its link works once. 
Made-up and expired links are refused. Two simultaneous uses leave 
exactly one winner. Resend gives a new link and kills the old one, 
and it sends nothing if the address is already confirmed.
Forgot password: the answer is the same for an email with an account 
and one without. Nothing is sent for a deactivated person. Only a 
fingerprint of the link is stored, and only the newest link works.
Reset password: the new password works and the old one does not. 
All sessions are removed. The cookies are cleared. The link works 
once. A weak password does not use up the link. */


import request from 'supertest';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { clearTestOutbox, getTestOutbox } from '../src/services/email.service.js';
import { SessionModel, UserModel } from '../src/models/index.js';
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

// Builds the "Cookie" header a browser would send back, from the Set-Cookie lines of a response.
function cookieHeader(res: Response): string {
    const lines = (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    return lines
        .map((line) => line.split(';')[0])
        .filter((pair) => !pair.endsWith('='))
        .join('; ');
}

// Reads the secret token out of the link inside the newest email in the outbox.
function lastEmailToken(): string {
    const outbox = getTestOutbox();
    const message = outbox[outbox.length - 1];
    const link = message.text.match(/https?:\/\/\S+/)![0];
    return new URL(link).searchParams.get('token')!;
}

const register = () => request(app).post('/api/v1/auth/register').send(signup);
const post = (path: string, body: object = {}) => request(app).post(`/api/v1/auth${path}`).send(body);

beforeAll(connectTestDb);
beforeEach(async () => {
    await clearTestDb();
    clearTestOutbox(); // forget emails from earlier tests
});
afterAll(disconnectTestDb);

describe('confirming the email address', () => {
    it('sends a confirmation email at sign-up, and the link inside confirms the address', async () => {
        const first = await register();
        expect(first.body.user.emailVerified).toBe(false);

        expect(getTestOutbox()).toHaveLength(1);
        expect(getTestOutbox()[0].to).toBe(signup.email);
        expect(getTestOutbox()[0].subject).toMatch(/confirm/i);
        expect(getTestOutbox()[0].text).toContain('/verify-email?token=');

        const res = await post('/verify-email', { token: lastEmailToken() });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true });

        const me = await request(app).get('/api/v1/auth/me').set('Cookie', cookieHeader(first));
        expect(me.body.user.emailVerified).toBe(true);
        const user = await UserModel.findOne({ email: signup.email }).select('+emailVerifyTokenHash +emailVerifyExpiresAt');
        expect(user?.emailVerifyTokenHash).toBeUndefined(); // the used fingerprint was removed
    });

    it('works only once, and rejects made-up or expired links (400)', async () => {
        await register();
        const token = lastEmailToken();
        expect((await post('/verify-email', { token })).status).toBe(200);
        expect((await post('/verify-email', { token })).status).toBe(400); // already used
        expect((await post('/verify-email', { token: 'made-up-token' })).status).toBe(400);
        expect((await post('/verify-email', {})).status).toBe(400); // no token at all

        clearTestOutbox();
        await UserModel.updateOne({ email: signup.email }, { emailVerified: false, emailVerifyTokenHash: 'x', emailVerifyExpiresAt: new Date(Date.now() - 1000) });
        expect((await post('/verify-email', { token: 'x' })).status).toBe(400);
    });

    it('lets only one of two simultaneous uses of the same link succeed', async () => {
        await register();
        const token = lastEmailToken();
        const [a, b] = await Promise.all([post('/verify-email', { token }), post('/verify-email', { token })]);
        expect([a.status, b.status].sort()).toEqual([200, 400]);
    });

    it('can be sent again by a signed-in person: a new link, and the old link stops working', async () => {
        const first = await register();
        const oldToken = lastEmailToken();

        expect((await post('/resend-verification')).status).toBe(401); // not signed in

        const res = await request(app).post('/api/v1/auth/resend-verification').set('Cookie', cookieHeader(first));
        expect(res.status).toBe(200);
        expect(getTestOutbox()).toHaveLength(2);
        const newToken = lastEmailToken();
        expect(newToken).not.toBe(oldToken);

        expect((await post('/verify-email', { token: oldToken })).status).toBe(400);
        expect((await post('/verify-email', { token: newToken })).status).toBe(200);
    });

    it('does not send another email when the address is already confirmed', async () => {
        const first = await register();
        await post('/verify-email', { token: lastEmailToken() });
        clearTestOutbox();
        const res = await request(app).post('/api/v1/auth/resend-verification').set('Cookie', cookieHeader(first));
        expect(res.status).toBe(200);
        expect(getTestOutbox()).toHaveLength(0);
    });
});

describe('forgot password', () => {
    beforeEach(async () => {
        await register();
        clearTestOutbox();
    });

    it('answers exactly the same for an email with an account and one without', async () => {
        const known = await post('/forgot-password', { email: signup.email });
        const unknown = await post('/forgot-password', { email: 'nobody@glowsalon.test' });
        expect(known.status).toBe(202);
        expect(unknown.status).toBe(202);
        expect(known.body).toEqual(unknown.body);
        expect(getTestOutbox()).toHaveLength(1); // only the real account got an email
        expect(getTestOutbox()[0].to).toBe(signup.email);
        expect(getTestOutbox()[0].text).toContain('/reset-password?token=');
    });

    it('sends nothing for a deactivated person, and rejects a badly written email (400)', async () => {
        await UserModel.updateOne({ email: signup.email }, { isActive: false });
        expect((await post('/forgot-password', { email: signup.email })).status).toBe(202);
        expect(getTestOutbox()).toHaveLength(0);
        expect((await post('/forgot-password', { email: 'not-an-email' })).status).toBe(400);
    });

    it('stores only a fingerprint of the reset token, valid for about an hour', async () => {
        await post('/forgot-password', { email: signup.email });
        const token = lastEmailToken();
        const user = await UserModel.findOne({ email: signup.email }).select('+resetTokenHash +resetExpiresAt');
        expect(user?.resetTokenHash).toHaveLength(64);
        expect(user?.resetTokenHash).not.toContain(token);
        const minutes = (user!.resetExpiresAt!.getTime() - Date.now()) / 60_000;
        expect(minutes).toBeGreaterThan(55);
        expect(minutes).toBeLessThanOrEqual(60);
    });

    it('keeps only the newest link working when a second one is requested', async () => {
        await post('/forgot-password', { email: signup.email });
        const firstToken = lastEmailToken();
        await post('/forgot-password', { email: signup.email });
        const secondToken = lastEmailToken();
        expect((await post('/reset-password', { token: firstToken, password: 'Brand-new-pass-1' })).status).toBe(400);
        expect((await post('/reset-password', { token: secondToken, password: 'Brand-new-pass-1' })).status).toBe(204);
    });
});

describe('reset password', () => {
    it('sets the new password, ends all sessions, and the link works only once', async () => {
        const first = await register();
        const oldCookies = cookieHeader(first);
        await post('/forgot-password', { email: signup.email });
        const token = lastEmailToken();

        const res = await post('/reset-password', { token, password: 'Brand-new-pass-1' });
        expect(res.status).toBe(204);
        // The cookies of this browser are cleared too.
        const cleared = (res.headers['set-cookie'] as unknown as string[]).join('\n');
        expect(cleared).toMatch(/rd_access=;/);
        expect(cleared).toMatch(/rd_refresh=;/);

        // The old password stops working and the new one works.
        expect((await post('/login', { email: signup.email, password: signup.password })).status).toBe(401);
        expect((await post('/login', { email: signup.email, password: 'Brand-new-pass-1' })).status).toBe(200);

        // Everyone who was signed in before the reset is signed out: their refresh token is gone.
        expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', oldCookies)).status).toBe(401);

        // The link cannot be used a second time.
        expect((await post('/reset-password', { token, password: 'Another-pass-2' })).status).toBe(400);
    });

    it('removes every session of the person, not only one', async () => {
        await register();
        await post('/login', { email: signup.email, password: signup.password });
        await post('/login', { email: signup.email, password: signup.password });
        expect(await SessionModel.countDocuments()).toBe(3);

        await post('/forgot-password', { email: signup.email });
        await post('/reset-password', { token: lastEmailToken(), password: 'Brand-new-pass-1' });
        expect(await SessionModel.countDocuments()).toBe(0);
    });

    it('refuses a weak password without using up the link', async () => {
        await register();
        await post('/forgot-password', { email: signup.email });
        const token = lastEmailToken();

        const weak = await post('/reset-password', { token, password: 'short' });
        expect(weak.status).toBe(400);
        expect(weak.body.error.code).toBe('VALIDATION_ERROR');

        expect((await post('/reset-password', { token, password: 'Brand-new-pass-1' })).status).toBe(204);
    });

    it('rejects made-up and expired links (400)', async () => {
        await register();
        expect((await post('/reset-password', { token: 'made-up-token', password: 'Brand-new-pass-1' })).status).toBe(400);

        await post('/forgot-password', { email: signup.email });
        const token = lastEmailToken();
        await UserModel.updateOne({ email: signup.email }, { resetExpiresAt: new Date(Date.now() - 1000) });
        expect((await post('/reset-password', { token, password: 'Brand-new-pass-1' })).status).toBe(400);
    });

    it('lets only one of two simultaneous uses of the same link succeed', async () => {
        await register();
        await post('/forgot-password', { email: signup.email });
        const token = lastEmailToken();
        const [a, b] = await Promise.all([
            post('/reset-password', { token, password: 'Brand-new-pass-1' }),
            post('/reset-password', { token, password: 'Other-new-pass-2' }),
        ]);
        expect([a.status, b.status].sort()).toEqual([204, 400]);
    });
});