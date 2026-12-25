/* 5 tests with real requests and a real database. They check that:
location events are recorded in order, with the actor, the entity and 
the address;
nothing is written when an action is invalid, forbidden or aimed at 
something that doesn't exist;
each business's entries stay separate;
invitation events are recorded, and the secret token never appears in 
the log;
nothing is written for a refused invitation. */

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { AuditLogModel, InviteModel, LocationModel, OrganizationModel, UserModel } from '../src/models/index.js';
import { clearTestOutbox, getTestOutbox } from '../src/services/email.service.js';
import { signAccessToken } from '../src/utils/tokens.js';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb.js';

// Talking to a database takes longer than the other tests, so we allow more time.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const app = createApp();

beforeAll(async () => {
    await connectTestDb();
    await InviteModel.init(); // builds the invitation indexes in the test database
});
beforeEach(async () => {
    await clearTestDb();
    await InviteModel.deleteMany({});
    clearTestOutbox();
});
afterAll(disconnectTestDb);

// A business with its owner (created directly in the database) and a ready-made Authorization header.
async function makeBusiness(name = 'Glow Salon') {
    const org = await OrganizationModel.create({ name });
    const owner = await UserModel.create({
        orgId: org._id,
        name: 'Priya Sharma',
        email: `owner@${name.replace(/\s/g, '').toLowerCase()}.test`,
        passwordHash: 'x'.repeat(30),
        role: 'owner',
    });
    const token = signAccessToken({ userId: String(owner._id), orgId: String(org._id), role: 'owner' });
    return { org, owner, auth: { Authorization: `Bearer ${token}` } };
}

const NEW_LOCATION = { name: 'Main Street Clinic', timezone: 'Asia/Kolkata' };

describe('audit log: locations', () => {
    it('records who created, changed and deleted a location, in order', async () => {
        const b = await makeBusiness();
        const created = await request(app).post('/api/v1/locations').set(b.auth).send(NEW_LOCATION);
        const id = created.body.location.id;
        await request(app).patch(`/api/v1/locations/${id}`).set(b.auth).send({ name: 'Renamed clinic' });
        await request(app).delete(`/api/v1/locations/${id}`).set(b.auth);

        const entries = await AuditLogModel.find({ orgId: b.org._id }).sort({ createdAt: 1 });
        expect(entries.map((e) => e.action)).toEqual(['location.created', 'location.updated', 'location.deleted']);
        for (const entry of entries) {
            expect(String(entry.actorId)).toBe(String(b.owner._id));
            expect(entry.entity).toBe('location');
            expect(String(entry.entityId)).toBe(id);
            expect(entry.ip).toBeTruthy();
        }
    });

    it('writes nothing when the action fails or is not allowed', async () => {
        const b = await makeBusiness();
        const manager = await UserModel.create({
            orgId: b.org._id, name: 'A manager', email: 'manager@team.test', passwordHash: 'x'.repeat(30), role: 'manager',
        });
        const managerAuth = { Authorization: `Bearer ${signAccessToken({ userId: String(manager._id), orgId: String(b.org._id), role: 'manager' })}` };

        const invalid = await request(app).post('/api/v1/locations').set(b.auth).send({ name: 'A', timezone: 'Mars/Base' });
        const forbidden = await request(app).post('/api/v1/locations').set(managerAuth).send(NEW_LOCATION);
        const missing = await request(app).delete('/api/v1/locations/65a1b2c3d4e5f60718293a4c').set(b.auth);
        expect([invalid.status, forbidden.status, missing.status]).toEqual([400, 403, 404]);
        expect(await AuditLogModel.countDocuments()).toBe(0);
    });

    it("keeps each business's entries separate", async () => {
        const a = await makeBusiness('Glow Salon');
        const b = await makeBusiness('Other Salon');
        await request(app).post('/api/v1/locations').set(a.auth).send(NEW_LOCATION);
        await request(app).post('/api/v1/locations').set(b.auth).send(NEW_LOCATION);
        expect(await AuditLogModel.countDocuments({ orgId: a.org._id })).toBe(1);
        expect(await AuditLogModel.countDocuments({ orgId: b.org._id })).toBe(1);
    });
});

describe('audit log: invitations', () => {
    it('records an invitation being sent, revoked and accepted, and never stores the secret token', async () => {
        const b = await makeBusiness();
        const location = await LocationModel.create({ orgId: b.org._id, name: 'Main', timezone: 'Asia/Kolkata' });

        const sent = await request(app)
            .post('/api/v1/invites')
            .set(b.auth)
            .send({ email: 'ravi@glowsalon.test', role: 'staff', locationIds: [String(location._id)] });
        expect(sent.status).toBe(201);
        const token = decodeURIComponent(getTestOutbox().at(-1)!.text.match(/token=([^\s]+)/)![1]);

        const accepted = await request(app)
            .post('/api/v1/invites/accept')
            .send({ token, name: 'Ravi Kumar', password: 'Abcdefg1' });
        expect(accepted.status).toBe(201);

        // A second invitation, cancelled before anybody used it.
        const second = await request(app)
            .post('/api/v1/invites')
            .set(b.auth)
            .send({ email: 'asha@glowsalon.test', role: 'manager', locationIds: [String(location._id)] });
        await request(app).delete(`/api/v1/invites/${second.body.invite.id}`).set(b.auth);

        const entries = await AuditLogModel.find({ orgId: b.org._id }).sort({ createdAt: 1 });
        expect(entries.map((e) => e.action)).toEqual(['invite.sent', 'invite.accepted', 'invite.sent', 'invite.revoked']);
        expect(String(entries[0].actorId)).toBe(String(b.owner._id));
        // The person who accepted is recorded as the actor of the acceptance.
        expect(String(entries[1].actorId)).toBe(accepted.body.user.id);
        expect(entries[1].entity).toBe('user');
        // Nothing secret is saved in the log.
        expect(JSON.stringify(entries)).not.toContain(token);
    });

    it('writes nothing when an invitation is refused', async () => {
        const b = await makeBusiness();
        const res = await request(app)
            .post('/api/v1/invites')
            .set(b.auth)
            .send({ email: b.owner.email, role: 'staff', locationIds: ['65a1b2c3d4e5f60718293a4c'] });
        expect(res.status).toBeGreaterThanOrEqual(400);
        const wrongToken = await request(app).post('/api/v1/invites/accept').send({ token: 'wrong-token', name: 'Ravi Kumar', password: 'Abcdefg1' });
        expect(wrongToken.status).toBe(400);
        expect(await AuditLogModel.countDocuments()).toBe(0);
    });
});