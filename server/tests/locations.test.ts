/* 23 tests with real requests and a real database. They check that:
every location route needs a sign-in (including a switched-off person);
an owner can create, list, read, change and delete locations, but only
in their own business;
the business always comes from the token, never from the request;
a business cannot see or change another business's locations;
deleting a location also removes it from the team's lists;
managers and staff see only their assigned locations, and cannot 
create, change or delete. */


import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '@rd/shared';
import { createApp } from '../src/app.js';
import { LocationModel, OrganizationModel, UserModel } from '../src/models/index.js';
import { signAccessToken } from '../src/utils/tokens.js';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb.js';

// Talking to a database takes longer than the other tests, so we allow more time.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const app = createApp();

beforeAll(connectTestDb);
beforeEach(clearTestDb);
afterAll(disconnectTestDb);

// ---------- Helpers that build people and businesses directly in the test database ----------
// (They skip the sign-up route on purpose: sign-up is limited to 5 per hour per address.)

// A person who is signed in: their database id, business id, and a ready-made "Authorization" header.
interface Person {
    userId: string;
    orgId: string;
    auth: { Authorization: string };
}

// Creates a business with its owner.
async function makeBusiness(name: string): Promise<Person> {
    const org = await OrganizationModel.create({ name });
    const user = await UserModel.create({
        orgId: org._id,
        name: `Owner of ${name}`,
        email: `owner@${name.toLowerCase().replace(/\s+/g, '')}.test`,
        passwordHash: 'x'.repeat(30),
        role: 'owner',
    });
    return person(user._id, org._id, 'owner');
}

// Adds a manager or staff member to a business, working at the given locations.
async function makeTeamMember(orgId: string, role: Role, locationIds: string[] = []): Promise<Person> {
    const user = await UserModel.create({
        orgId,
        name: `A ${role}`,
        email: `${role}-${Math.random().toString(36).slice(2)}@team.test`,
        passwordHash: 'x'.repeat(30),
        role,
        locationIds,
    });
    return person(user._id, orgId, role);
}

function person(userId: unknown, orgId: unknown, role: Role): Person {
    const token = signAccessToken({ userId: String(userId), orgId: String(orgId), role });
    return { userId: String(userId), orgId: String(orgId), auth: { Authorization: `Bearer ${token}` } };
}

// Adds a location straight into the database.
const addLocation = (orgId: string, name: string, extra: object = {}) =>
    LocationModel.create({ orgId, name, timezone: 'Asia/Kolkata', ...extra });

const NEW_LOCATION = { name: 'Main Street Clinic', address: '12 Main Street', timezone: 'Asia/Kolkata' };

// ---------- Signed-in people only ----------

describe('locations: signing in is required', () => {
    it.each([
        ['get', '/api/v1/locations'],
        ['get', '/api/v1/locations/65a1b2c3d4e5f60718293a4c'],
        ['post', '/api/v1/locations'],
        ['patch', '/api/v1/locations/65a1b2c3d4e5f60718293a4c'],
        ['delete', '/api/v1/locations/65a1b2c3d4e5f60718293a4c'],
    ] as const)('%s %s without a token gives 401', async (method, url) => {
        const res = await request(app)[method](url);
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('refuses a person who was switched off, even with a valid token', async () => {
        const owner = await makeBusiness('Glow Salon');
        await UserModel.updateOne({ _id: owner.userId }, { isActive: false });
        const res = await request(app).get('/api/v1/locations').set(owner.auth);
        expect(res.status).toBe(401);
    });
});

// ---------- Owners ----------

describe('owner: create, list, read', () => {
    it('creates a location in their own business', async () => {
        const owner = await makeBusiness('Glow Salon');
        const res = await request(app).post('/api/v1/locations').set(owner.auth).send(NEW_LOCATION);
        expect(res.status).toBe(201);
        expect(res.body.location).toMatchObject({ ...NEW_LOCATION, orgId: owner.orgId });
        expect(typeof res.body.location.id).toBe('string');
        expect(new Date(res.body.location.createdAt).toString()).not.toBe('Invalid Date');
    });

    it('ignores an orgId in the request body: the business always comes from the token', async () => {
        const owner = await makeBusiness('Glow Salon');
        const other = await makeBusiness('Other Salon');
        const res = await request(app)
            .post('/api/v1/locations')
            .set(owner.auth)
            .send({ ...NEW_LOCATION, orgId: other.orgId });
        expect(res.status).toBe(201);
        expect(res.body.location.orgId).toBe(owner.orgId);
        expect(await LocationModel.countDocuments({ orgId: other.orgId })).toBe(0);
    });

    it('rejects an invalid time zone or a too-short name with 400', async () => {
        const owner = await makeBusiness('Glow Salon');
        const badZone = await request(app).post('/api/v1/locations').set(owner.auth).send({ name: 'Main', timezone: 'Mars/Base' });
        expect(badZone.status).toBe(400);
        expect(badZone.body.error.code).toBe('VALIDATION_ERROR');
        const shortName = await request(app).post('/api/v1/locations').set(owner.auth).send({ name: 'A', timezone: 'Asia/Kolkata' });
        expect(shortName.status).toBe(400);
    });

    it('lists every location of their business and none of another business', async () => {
        const owner = await makeBusiness('Glow Salon');
        const other = await makeBusiness('Other Salon');
        await addLocation(owner.orgId, 'First');
        await addLocation(owner.orgId, 'Second');
        await addLocation(other.orgId, 'Not yours');
        const res = await request(app).get('/api/v1/locations').set(owner.auth);
        expect(res.status).toBe(200);
        expect(res.body.locations.map((l: { name: string }) => l.name)).toEqual(['First', 'Second']);
    });

    it('opens one of their own locations', async () => {
        const owner = await makeBusiness('Glow Salon');
        const location = await addLocation(owner.orgId, 'First');
        const res = await request(app).get(`/api/v1/locations/${location._id}`).set(owner.auth);
        expect(res.status).toBe(200);
        expect(res.body.location.name).toBe('First');
    });

    it("gives 404 for another business's location (it looks like it does not exist)", async () => {
        const owner = await makeBusiness('Glow Salon');
        const other = await makeBusiness('Other Salon');
        const theirs = await addLocation(other.orgId, 'Not yours');
        const res = await request(app).get(`/api/v1/locations/${theirs._id}`).set(owner.auth);
        expect(res.status).toBe(404);
    });

    it('gives 400 when the id in the address is not a valid id', async () => {
        const owner = await makeBusiness('Glow Salon');
        const res = await request(app).get('/api/v1/locations/not-an-id').set(owner.auth);
        expect(res.status).toBe(400);
    });
});

describe('owner: update and delete', () => {
    it('changes the name and time zone', async () => {
        const owner = await makeBusiness('Glow Salon');
        const location = await addLocation(owner.orgId, 'Old name');
        const res = await request(app)
            .patch(`/api/v1/locations/${location._id}`)
            .set(owner.auth)
            .send({ name: 'New name', timezone: 'Asia/Dubai' });
        expect(res.status).toBe(200);
        expect(res.body.location).toMatchObject({ name: 'New name', timezone: 'Asia/Dubai' });
    });

    it('removes the saved address when an empty address is sent', async () => {
        const owner = await makeBusiness('Glow Salon');
        const location = await addLocation(owner.orgId, 'Main', { address: '12 Main Street' });
        const res = await request(app).patch(`/api/v1/locations/${location._id}`).set(owner.auth).send({ address: '' });
        expect(res.status).toBe(200);
        expect(res.body.location.address).toBeUndefined();
        expect((await LocationModel.findById(location._id))?.address).toBeUndefined();
    });

    it('refuses an update that changes nothing (400)', async () => {
        const owner = await makeBusiness('Glow Salon');
        const location = await addLocation(owner.orgId, 'Main');
        const res = await request(app).patch(`/api/v1/locations/${location._id}`).set(owner.auth).send({});
        expect(res.status).toBe(400);
    });

    it("cannot change or delete another business's location (404) and leaves it untouched", async () => {
        const owner = await makeBusiness('Glow Salon');
        const other = await makeBusiness('Other Salon');
        const theirs = await addLocation(other.orgId, 'Their name');
        const patch = await request(app).patch(`/api/v1/locations/${theirs._id}`).set(owner.auth).send({ name: 'Hacked' });
        const del = await request(app).delete(`/api/v1/locations/${theirs._id}`).set(owner.auth);
        expect(patch.status).toBe(404);
        expect(del.status).toBe(404);
        expect((await LocationModel.findById(theirs._id))?.name).toBe('Their name');
    });

    it('deletes a location and removes it from the assigned lists of the team', async () => {
        const owner = await makeBusiness('Glow Salon');
        const keep = await addLocation(owner.orgId, 'Keep');
        const remove = await addLocation(owner.orgId, 'Remove');
        const manager = await makeTeamMember(owner.orgId, 'manager', [String(keep._id), String(remove._id)]);
        const res = await request(app).delete(`/api/v1/locations/${remove._id}`).set(owner.auth);
        expect(res.status).toBe(204);
        expect(await LocationModel.findById(remove._id)).toBeNull();
        const user = await UserModel.findById(manager.userId);
        expect(user?.locationIds.map(String)).toEqual([String(keep._id)]);
    });
});

// ---------- Managers and staff ----------

describe('manager and staff: limited to their assigned locations', () => {
    it('sees only the assigned locations in the list', async () => {
        const owner = await makeBusiness('Glow Salon');
        const mine = await addLocation(owner.orgId, 'Mine');
        await addLocation(owner.orgId, 'Not mine');
        const manager = await makeTeamMember(owner.orgId, 'manager', [String(mine._id)]);
        const res = await request(app).get('/api/v1/locations').set(manager.auth);
        expect(res.status).toBe(200);
        expect(res.body.locations.map((l: { name: string }) => l.name)).toEqual(['Mine']);
    });

    it('can open an assigned location but gets 403 for another location of the same business', async () => {
        const owner = await makeBusiness('Glow Salon');
        const mine = await addLocation(owner.orgId, 'Mine');
        const notMine = await addLocation(owner.orgId, 'Not mine');
        const staff = await makeTeamMember(owner.orgId, 'staff', [String(mine._id)]);
        expect((await request(app).get(`/api/v1/locations/${mine._id}`).set(staff.auth)).status).toBe(200);
        expect((await request(app).get(`/api/v1/locations/${notMine._id}`).set(staff.auth)).status).toBe(403);
    });

    it.each(['manager', 'staff'] as const)('a %s cannot create, change or delete locations (403)', async (role) => {
        const owner = await makeBusiness('Glow Salon');
        const location = await addLocation(owner.orgId, 'Main');
        const member = await makeTeamMember(owner.orgId, role, [String(location._id)]);
        const create = await request(app).post('/api/v1/locations').set(member.auth).send(NEW_LOCATION);
        const patch = await request(app).patch(`/api/v1/locations/${location._id}`).set(member.auth).send({ name: 'X1' });
        const del = await request(app).delete(`/api/v1/locations/${location._id}`).set(member.auth);
        expect([create.status, patch.status, del.status]).toEqual([403, 403, 403]);
        expect(await LocationModel.countDocuments({ orgId: owner.orgId })).toBe(1);
    });

    it("cannot see a different business's locations at all (404, not 403)", async () => {
        const owner = await makeBusiness('Glow Salon');
        const other = await makeBusiness('Other Salon');
        const theirs = await addLocation(other.orgId, 'Not yours');
        const manager = await makeTeamMember(owner.orgId, 'manager', []);
        const res = await request(app).get(`/api/v1/locations/${theirs._id}`).set(manager.auth);
        expect(res.status).toBe(404);
    });
});