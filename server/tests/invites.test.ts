/* 16 route tests for invitations: owner access, creating/listing/cancelling invitations,
and accepting links for website and mobile clients. */

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '@rd/shared';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import {
  InviteModel,
  LocationModel,
  OrganizationModel,
  SessionModel,
  UserModel,
} from '../src/models/index.js';
import { clearTestOutbox, getTestOutbox } from '../src/services/email.service.js';
import { signAccessToken } from '../src/utils/tokens.js';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb.js';

// Database requests take longer than the small unit tests.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const app = createApp();

interface Person {
  userId: string;
  orgId: string;
  auth: { Authorization: string };
}

beforeAll(async () => {
  await connectTestDb();
  await InviteModel.init();
});

beforeEach(async () => {
  await clearTestDb();
  await InviteModel.deleteMany({});
  clearTestOutbox();
});

afterAll(disconnectTestDb);

function person(userId: unknown, orgId: unknown, role: Role): Person {
  const token = signAccessToken({ userId: String(userId), orgId: String(orgId), role });
  return {
    userId: String(userId),
    orgId: String(orgId),
    auth: { Authorization: `Bearer ${token}` },
  };
}

async function makeBusiness(name: string): Promise<Person> {
  const org = await OrganizationModel.create({ name });
  const user = await UserModel.create({
    orgId: org._id,
    name: `Owner of ${name}`,
    email: `owner-${name.toLowerCase().replace(/\s+/g, '-')}@test.example`,
    passwordHash: 'x'.repeat(30),
    role: 'owner',
  });

  return person(user._id, org._id, 'owner');
}

async function makeTeamMember(orgId: string, role: 'manager' | 'staff'): Promise<Person> {
  const user = await UserModel.create({
    orgId,
    name: `A ${role}`,
    email: `${role}-${Math.random().toString(36).slice(2)}@test.example`,
    passwordHash: 'x'.repeat(30),
    role,
  });

  return person(user._id, orgId, role);
}

async function addLocation(orgId: string, name: string) {
  return LocationModel.create({ orgId, name, timezone: 'Asia/Kolkata' });
}

function lastEmailToken(): string {
  const messages = getTestOutbox();
  const message = messages[messages.length - 1];
  const link = message?.text.match(/https?:\/\/\S+/)?.[0];

  if (!link) {
    throw new Error('The invitation email did not contain a link.');
  }

  const token = new URL(link).searchParams.get('token');
  if (!token) {
    throw new Error('The invitation link did not contain a token.');
  }

  return token;
}

async function makeInvitation(
  owner: Person,
  locationId: string,
  email = 'new-person@test.example',
) {
  return request(app)
    .post('/api/v1/invites')
    .set(owner.auth)
    .send({ email, role: 'staff', locationIds: [locationId] });
}

describe('owner-only invitation routes', () => {
  it('requires sign-in for create, list, and cancel routes', async () => {
    const id = new Types.ObjectId().toString();

    const list = await request(app).get('/api/v1/invites');
    const create = await request(app)
      .post('/api/v1/invites')
      .send({ email: 'new-person@test.example', role: 'staff', locationIds: [id] });
    const cancel = await request(app).delete(`/api/v1/invites/${id}`);

    expect([list.status, create.status, cancel.status]).toEqual([401, 401, 401]);
  });

  it('refuses managers and staff on create, list, and cancel routes', async () => {
    const owner = await makeBusiness('Glow Salon');
    const id = new Types.ObjectId().toString();

    for (const role of ['manager', 'staff'] as const) {
      const member = await makeTeamMember(owner.orgId, role);
      const list = await request(app).get('/api/v1/invites').set(member.auth);
      const create = await request(app)
        .post('/api/v1/invites')
        .set(member.auth)
        .send({ email: `${role}-invite@test.example`, role: 'staff', locationIds: [id] });
      const cancel = await request(app).delete(`/api/v1/invites/${id}`).set(member.auth);

      expect([list.status, create.status, cancel.status]).toEqual([403, 403, 403]);
    }
  });

  it('lets an owner create an invitation and returns a safe invitation shape', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(owner.orgId, 'Main');
    const email = 'new-person@test.example';

    const res = await makeInvitation(owner, String(location._id), email);

    expect(res.status).toBe(201);
    expect(res.body.invite).toMatchObject({
      email,
      role: 'staff',
      locationIds: [String(location._id)],
      status: 'pending',
    });
    expect(res.body.invite).not.toHaveProperty('tokenHash');
    expect(getTestOutbox()).toHaveLength(1);
    expect(getTestOutbox()[0].to).toBe(email);
  });

  it('rejects invalid invitation details before creating anything', async () => {
    const owner = await makeBusiness('Glow Salon');

    const res = await request(app)
      .post('/api/v1/invites')
      .set(owner.auth)
      .send({ email: 'not-an-email', role: 'owner', locationIds: [] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await InviteModel.countDocuments()).toBe(0);
  });

  it('does not allow an owner to invite someone to another business’s location', async () => {
    const owner = await makeBusiness('Glow Salon');
    const other = await makeBusiness('Other Salon');
    const otherLocation = await addLocation(other.orgId, 'Other');

    const res = await makeInvitation(owner, String(otherLocation._id));

    expect(res.status).toBe(400);
    expect(await InviteModel.countDocuments()).toBe(0);
  });

  it('returns a conflict when the same email already has a pending invitation', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(owner.orgId, 'Main');
    const email = 'new-person@test.example';

    expect((await makeInvitation(owner, String(location._id), email)).status).toBe(201);
    const duplicate = await makeInvitation(owner, String(location._id), email);

    expect(duplicate.status).toBe(409);
    expect(await InviteModel.countDocuments({ email, status: 'pending' })).toBe(1);
  });

  it('lists only invitations for the owner’s business without exposing token fingerprints', async () => {
    const owner = await makeBusiness('Glow Salon');
    const other = await makeBusiness('Other Salon');
    const location = await addLocation(owner.orgId, 'Main');
    const otherLocation = await addLocation(other.orgId, 'Other');

    await makeInvitation(owner, String(location._id), 'mine@test.example');
    await makeInvitation(other, String(otherLocation._id), 'theirs@test.example');

    const res = await request(app).get('/api/v1/invites').set(owner.auth);

    expect(res.status).toBe(200);
    expect(res.body.invites.map((invite: { email: string }) => invite.email)).toEqual([
      'mine@test.example',
    ]);
    expect(res.body.invites[0]).not.toHaveProperty('tokenHash');
  });

  it('cancels a pending invitation with a 204 response', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(owner.orgId, 'Main');
    const created = await makeInvitation(owner, String(location._id));

    const res = await request(app)
      .delete(`/api/v1/invites/${created.body.invite.id}`)
      .set(owner.auth);

    expect(res.status).toBe(204);
    expect((await InviteModel.findById(created.body.invite.id))?.status).toBe('revoked');
  });

  it('rejects an invalid invitation id when cancelling', async () => {
    const owner = await makeBusiness('Glow Salon');

    const res = await request(app).delete('/api/v1/invites/not-an-id').set(owner.auth);

    expect(res.status).toBe(400);
  });

  it('does not cancel another business’s invitation or an invitation already accepted', async () => {
    const owner = await makeBusiness('Glow Salon');
    const other = await makeBusiness('Other Salon');
    const ownerLocation = await addLocation(owner.orgId, 'Main');
    const otherLocation = await addLocation(other.orgId, 'Other');

    const theirs = await makeInvitation(other, String(otherLocation._id), 'theirs@test.example');
    const accepted = await makeInvitation(
      owner,
      String(ownerLocation._id),
      'accepted@test.example',
    );
    await InviteModel.updateOne({ _id: accepted.body.invite.id }, { $set: { status: 'accepted' } });

    const cancelTheirs = await request(app)
      .delete(`/api/v1/invites/${theirs.body.invite.id}`)
      .set(owner.auth);
    const cancelAccepted = await request(app)
      .delete(`/api/v1/invites/${accepted.body.invite.id}`)
      .set(owner.auth);

    expect([cancelTheirs.status, cancelAccepted.status]).toEqual([404, 404]);
    expect((await InviteModel.findById(theirs.body.invite.id))?.status).toBe('pending');
    expect((await InviteModel.findById(accepted.body.invite.id))?.status).toBe('accepted');
  });
});

describe('accepting invitation routes', () => {
  it('accepts a valid invitation for the website and sets sign-in cookies', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(owner.orgId, 'Main');
    await makeInvitation(owner, String(location._id));

    const res = await request(app).post('/api/v1/invites/accept').send({
      token: lastEmailToken(),
      name: 'New Person',
      password: 'Strong-password-1',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('new-person@test.example');
    expect(res.body.user.emailVerified).toBe(true);
    expect(res.body).not.toHaveProperty('refreshToken');

    const setCookie = res.headers['set-cookie'];
    const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
    expect(
      cookies?.some((cookie) => cookie.startsWith('rd_access=') && /HttpOnly/i.test(cookie)),
    ).toBe(true);
    expect(
      cookies?.some((cookie) => cookie.startsWith('rd_refresh=') && /HttpOnly/i.test(cookie)),
    ).toBe(true);
  });

  it('returns both tokens in the response for a mobile client without setting cookies', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(owner.orgId, 'Main');
    await makeInvitation(owner, String(location._id));

    const res = await request(app)
      .post('/api/v1/invites/accept')
      .set('X-Client-Type', 'mobile')
      .send({
        token: lastEmailToken(),
        name: 'New Person',
        password: 'Strong-password-1',
      });

    expect(res.status).toBe(201);
    expect(typeof res.body.accessToken).toBe('string');
    expect(typeof res.body.refreshToken).toBe('string');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('rejects invalid acceptance details without using up the invitation', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(owner.orgId, 'Main');
    await makeInvitation(owner, String(location._id));
    const token = lastEmailToken();

    const res = await request(app)
      .post('/api/v1/invites/accept')
      .send({ token, name: 'New Person', password: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect((await InviteModel.findOne({ email: 'new-person@test.example' }))?.status).toBe(
      'pending',
    );
  });

  it('rejects a made-up invitation token', async () => {
    const res = await request(app).post('/api/v1/invites/accept').send({
      token: 'not-a-real-token',
      name: 'New Person',
      password: 'Strong-password-1',
    });

    expect(res.status).toBe(400);
  });

  it('rejects an expired invitation token', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(owner.orgId, 'Main');
    const created = await makeInvitation(owner, String(location._id));
    const token = lastEmailToken();

    await InviteModel.updateOne(
      { _id: created.body.invite.id },
      { $set: { expiresAt: new Date(Date.now() - 1_000) } },
    );

    const res = await request(app)
      .post('/api/v1/invites/accept')
      .send({ token, name: 'New Person', password: 'Strong-password-1' });

    expect(res.status).toBe(400);
  });

  it('allows only one of two simultaneous acceptance requests to succeed', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(owner.orgId, 'Main');
    await makeInvitation(owner, String(location._id));
    const body = {
      token: lastEmailToken(),
      name: 'New Person',
      password: 'Strong-password-1',
    };

    const [first, second] = await Promise.all([
      request(app).post('/api/v1/invites/accept').send(body),
      request(app).post('/api/v1/invites/accept').send(body),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 400]);
    expect(await UserModel.countDocuments({ email: 'new-person@test.example' })).toBe(1);
    expect(await SessionModel.countDocuments()).toBe(1);
  });
});
