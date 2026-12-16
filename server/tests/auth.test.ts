/* 22 tests that call the real routes:
Sign-up: it creates the business and the owner, passwords are stored 
only as hashes, mobile works, duplicate emails are refused, two 
simultaneous sign-ups with the same email leave exactly one account, 
and a caller cannot choose a role.
Login: a wrong password and an unknown email give the same answer, 
and a deactivated person is refused.
Refresh: each token works only once, and two simultaneous refreshes 
with one token give exactly one winner.
Logout and "who am I": the session ends, owners see all locations, 
and managers see only theirs. */


import request from 'supertest';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { LocationModel, OrganizationModel, SessionModel, UserModel } from '../src/models/index.js';
import { hashPassword } from '../src/utils/password.js';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb.js';

// Talking to a database takes longer than the other tests, so we allow more time.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const app = createApp();

// A valid sign-up that the tests reuse.
const signup = {
    name: 'Priya Sharma',
    email: 'priya@glowsalon.test',
    password: 'Correct-horse-1',
    organizationName: 'Glow Salon',
};

// Builds the "Cookie" header a browser would send back, from the Set-Cookie lines of a response.
// Cookies that were cleared (empty value) are left out.
function cookieHeader(res: Response): string {
    const lines = (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    return lines
        .map((line) => line.split(';')[0])
        .filter((pair) => !pair.endsWith('='))
        .join('; ');
}

// Signs up and returns the response, to save typing in the tests below.
const register = (body: object = signup) => request(app).post('/api/v1/auth/register').send(body);

beforeAll(connectTestDb);
beforeEach(clearTestDb);
afterAll(disconnectTestDb);

describe('POST /auth/register', () => {
    it('creates the business and its owner, and signs them in with httpOnly cookies', async () => {
        const res = await register();
        expect(res.status).toBe(201);
        expect(res.body.user).toMatchObject({ name: 'Priya Sharma', email: 'priya@glowsalon.test', role: 'owner', emailVerified: false });
        expect(typeof res.body.accessToken).toBe('string');
        expect(res.body.refreshToken).toBeUndefined(); // the website never gets the refresh token in the body

        const cookies = (res.headers['set-cookie'] as unknown as string[]).join('\n');
        expect(cookies).toMatch(/rd_access=.*HttpOnly/);
        expect(cookies).toMatch(/rd_refresh=.*Path=\/api\/v1\/auth.*HttpOnly/);
        expect(cookies).toMatch(/SameSite=Lax/);

        expect(await OrganizationModel.countDocuments()).toBe(1);
        expect(await UserModel.countDocuments()).toBe(1);
    });

    it('never stores or returns the plain password, and stores only a fingerprint of the email token', async () => {
        const res = await register();
        expect(JSON.stringify(res.body)).not.toContain('Correct-horse-1');
        expect(res.body.user.passwordHash).toBeUndefined();
        const user = await UserModel.findOne({ email: signup.email }).select('+passwordHash +emailVerifyTokenHash +emailVerifyExpiresAt');
        expect(user?.passwordHash).not.toContain('Correct-horse-1');
        expect(user?.passwordHash.startsWith('$2')).toBe(true);
        expect(user?.emailVerifyTokenHash).toHaveLength(64);
        expect(user!.emailVerifyExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    });

    it('gives the mobile app its tokens in the body and sets no cookies', async () => {
        const res = await request(app).post('/api/v1/auth/register').set('X-Client-Type', 'mobile').send(signup);
        expect(res.status).toBe(201);
        expect(typeof res.body.refreshToken).toBe('string');
        expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('rejects a second account with the same email, even in other letters (409)', async () => {
        await register();
        const res = await register({ ...signup, email: 'PRIYA@GlowSalon.test', organizationName: 'Another Salon' });
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('CONFLICT');
        expect(await OrganizationModel.countDocuments()).toBe(1); // no empty business left behind
    });

    it('lets only one of two simultaneous sign-ups with the same email succeed', async () => {
        const [a, b] = await Promise.all([register(), register({ ...signup, organizationName: 'Second Salon' })]);
        expect([a.status, b.status].sort()).toEqual([201, 409]);
        expect(await UserModel.countDocuments()).toBe(1);
        expect(await OrganizationModel.countDocuments()).toBe(1); // the loser's business was cleaned up
    });

    it('rejects invalid data with field messages (400)', async () => {
        const res = await register({ name: '', email: 'bad', password: 'short', organizationName: 'x' });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(Object.keys(res.body.error.details)).toEqual(expect.arrayContaining(['name', 'email', 'password', 'organizationName']));
        expect(await UserModel.countDocuments()).toBe(0);
    });

    it('ignores a role or orgId sent by the caller: the new person is always an owner of a new business', async () => {
        const res = await register({ ...signup, role: 'staff', orgId: '65a1b2c3d4e5f60718293a4c' } as object);
        expect(res.status).toBe(201);
        expect(res.body.user.role).toBe('owner');
        expect(res.body.user.orgId).not.toBe('65a1b2c3d4e5f60718293a4c');
    });
});

describe('POST /auth/login', () => {
    beforeEach(async () => {
        await register();
    });

    it('signs in with the right password (email letters do not matter) and records the login time', async () => {
        const res = await request(app).post('/api/v1/auth/login').send({ email: ' PRIYA@glowsalon.test ', password: signup.password });
        expect(res.status).toBe(200);
        expect(res.body.user.email).toBe('priya@glowsalon.test');
        expect(cookieHeader(res)).toContain('rd_access=');
        const user = await UserModel.findOne({ email: signup.email });
        expect(user?.lastLoginAt).toBeInstanceOf(Date);
    });

    it('gives the same answer for a wrong password and for an unknown email (401)', async () => {
        const wrongPassword = await request(app).post('/api/v1/auth/login').send({ email: signup.email, password: 'Wrong-password-1' });
        const unknownEmail = await request(app).post('/api/v1/auth/login').send({ email: 'nobody@glowsalon.test', password: 'Wrong-password-1' });
        expect(wrongPassword.status).toBe(401);
        expect(unknownEmail.status).toBe(401);
        expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
        expect(wrongPassword.body.error.code).toBe(unknownEmail.body.error.code);
    });

    it('refuses a deactivated person, even with the right password, with the same answer', async () => {
        await UserModel.updateOne({ email: signup.email }, { isActive: false });
        const res = await request(app).post('/api/v1/auth/login').send({ email: signup.email, password: signup.password });
        const wrong = await request(app).post('/api/v1/auth/login').send({ email: signup.email, password: 'Wrong-password-1' });
        expect(res.status).toBe(401);
        expect(res.body.error.message).toBe(wrong.body.error.message);
    });

    it('rejects a login without a password (400)', async () => {
        const res = await request(app).post('/api/v1/auth/login').send({ email: signup.email });
        expect(res.status).toBe(400);
    });
});

describe('POST /auth/refresh', () => {
    it('gives new tokens, and each refresh token works only once (rotation)', async () => {
        const first = await register();
        const cookies = cookieHeader(first);

        const second = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookies);
        expect(second.status).toBe(200);
        expect(cookieHeader(second)).toContain('rd_refresh=');
        expect(cookieHeader(second)).not.toBe(cookies);

        // The first refresh token was used up, so it must not work again.
        const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookies);
        expect(replay.status).toBe(401);
    });

    it('lets only one of two simultaneous refreshes with the same token succeed', async () => {
        const first = await register();
        const cookies = cookieHeader(first);
        const [a, b] = await Promise.all([
            request(app).post('/api/v1/auth/refresh').set('Cookie', cookies),
            request(app).post('/api/v1/auth/refresh').set('Cookie', cookies),
        ]);
        expect([a.status, b.status].sort()).toEqual([200, 401]);
        expect(await SessionModel.countDocuments()).toBe(1); // one old session removed, one new created
    });

    it('works with the token in the body for the mobile app', async () => {
        const first = await request(app).post('/api/v1/auth/register').set('X-Client-Type', 'mobile').send(signup);
        const res = await request(app)
            .post('/api/v1/auth/refresh')
            .set('X-Client-Type', 'mobile')
            .send({ refreshToken: first.body.refreshToken });
        expect(res.status).toBe(200);
        expect(typeof res.body.refreshToken).toBe('string');
        expect(res.body.refreshToken).not.toBe(first.body.refreshToken);
    });

    it('rejects a missing, made-up or expired token (401)', async () => {
        const none = await request(app).post('/api/v1/auth/refresh');
        const fake = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: 'made-up-token' });
        expect(none.status).toBe(401);
        expect(fake.status).toBe(401);

        const first = await register();
        await SessionModel.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
        const expired = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieHeader(first));
        expect(expired.status).toBe(401);
    });

    it('refuses to refresh for a person who was deactivated', async () => {
        const first = await register();
        await UserModel.updateOne({ email: signup.email }, { isActive: false });
        const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieHeader(first));
        expect(res.status).toBe(401);
    });
});

describe('POST /auth/logout', () => {
    it('ends the session, clears the cookies, and the refresh token stops working', async () => {
        const first = await register();
        const cookies = cookieHeader(first);

        const res = await request(app).post('/api/v1/auth/logout').set('Cookie', cookies);
        expect(res.status).toBe(204);
        expect(cookieHeader(res)).toBe(''); // both cookies were cleared
        expect(await SessionModel.countDocuments()).toBe(0);

        const after = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookies);
        expect(after.status).toBe(401);
    });

    it('is safe to call without being signed in', async () => {
        const res = await request(app).post('/api/v1/auth/logout');
        expect(res.status).toBe(204);
    });
});

describe('GET /auth/me', () => {
    it('returns the signed-in person (cookie or Bearer token)', async () => {
        const first = await register();
        const withCookie = await request(app).get('/api/v1/auth/me').set('Cookie', cookieHeader(first));
        expect(withCookie.status).toBe(200);
        expect(withCookie.body.user.email).toBe(signup.email);

        const withBearer = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${first.body.accessToken}`);
        expect(withBearer.status).toBe(200);
        expect(withBearer.body.user.role).toBe('owner');
    });

    it('shows an owner all locations of the business, and a manager only the assigned ones', async () => {
        const first = await register();
        const orgId = first.body.user.orgId;
        const [main, second] = await LocationModel.create([
            { orgId, name: 'Main shop', timezone: 'Asia/Kolkata' },
            { orgId, name: 'Second shop', timezone: 'Asia/Kolkata' },
        ]);

        const owner = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${first.body.accessToken}`);
        expect(owner.body.user.locationIds.sort()).toEqual([String(main._id), String(second._id)].sort());

        // A manager is created directly in the database and assigned to the first location only.
        await UserModel.create({
            orgId,
            name: 'Manager One',
            email: 'manager@glowsalon.test',
            passwordHash: await hashPassword('Manager-pass-1'),
            role: 'manager',
            locationIds: [main._id],
        });
        const login = await request(app).post('/api/v1/auth/login').send({ email: 'manager@glowsalon.test', password: 'Manager-pass-1' });
        const manager = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`);
        expect(manager.body.user.role).toBe('manager');
        expect(manager.body.user.locationIds).toEqual([String(main._id)]);
    });

    it('rejects a request without a token (401)', async () => {
        const res = await request(app).get('/api/v1/auth/me');
        expect(res.status).toBe(401);
    });

    it('stops working as soon as the person is deactivated', async () => {
        const first = await register();
        await UserModel.updateOne({ email: signup.email }, { isActive: false });
        const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${first.body.accessToken}`);
        expect(res.status).toBe(401);
    });
});