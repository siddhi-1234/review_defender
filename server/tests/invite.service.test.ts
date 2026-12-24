/* 17 tests for invitation service behavior: creating, listing and revoking invitations,
accepting links once, and handling expired invitations and deleted locations. */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '@rd/shared';
import {
  InviteModel,
  LocationModel,
  OrganizationModel,
  SessionModel,
  UserModel,
} from '../src/models/index.js';
import type { AuthContext } from '../src/middleware/authenticate.js';
import * as inviteService from '../src/services/invite.service.js';
import { clearTestOutbox, getTestOutbox } from '../src/services/email.service.js';
import { hashToken } from '../src/utils/tokens.js';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb.js';

// Database tests need more time than the quick unit tests.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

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

async function makeBusiness(name: string) {
  const org = await OrganizationModel.create({ name });
  const user = await UserModel.create({
    orgId: org._id,
    name: `Owner of ${name}`,
    email: `owner-${name.toLowerCase().replace(/\s+/g, '-')}@test.example`,
    passwordHash: 'x'.repeat(30),
    role: 'owner',
  });

  const auth: AuthContext = {
    userId: String(user._id),
    orgId: String(org._id),
    role: 'owner',
  };

  return { org, user, auth };
}

async function addLocation(orgId: string, name: string) {
  return LocationModel.create({ orgId, name, timezone: 'Asia/Kolkata' });
}

function createInput(email: string, locationIds: string[], role: 'manager' | 'staff' = 'staff') {
  return { email, role, locationIds };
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

async function seedInvite(
  auth: AuthContext,
  locationIds: string[],
  email: string,
  token: string,
  options: { expiresAt?: Date; status?: 'pending' | 'accepted' | 'expired' | 'revoked' } = {},
) {
  return InviteModel.create({
    orgId: auth.orgId,
    inviterId: auth.userId,
    email,
    role: 'staff',
    locationIds,
    tokenHash: hashToken(token),
    expiresAt: options.expiresAt ?? new Date(Date.now() + 60_000),
    status: options.status ?? 'pending',
  });
}

describe('creating invitations', () => {
  it('sends an invitation link and stores only its token fingerprint', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    const email = 'new-person@test.example';

    const invite = await inviteService.createInvite(
      owner.auth,
      createInput(email, [String(location._id), String(location._id)], 'manager'),
    );

    expect(invite.email).toBe(email);
    expect(invite.role).toBe('manager');
    expect(invite.locationIds).toEqual([String(location._id)]);
    expect(invite).not.toHaveProperty('tokenHash');
    expect(getTestOutbox()).toHaveLength(1);
    expect(getTestOutbox()[0].to).toBe(email);
    expect(getTestOutbox()[0].text).toContain('/accept-invite?token=');
    expect(getTestOutbox()[0].text).toContain('7 days');

    const token = lastEmailToken();
    const saved = await InviteModel.findById(invite.id).select('+tokenHash');
    expect(saved?.tokenHash).toBe(hashToken(token));
    expect(saved?.tokenHash).not.toContain(token);
  });

  it('refuses to create an invitation for someone who is not an owner', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    const manager = { ...owner.auth, role: 'manager' as Role };

    await expect(
      inviteService.createInvite(
        manager,
        createInput('new-person@test.example', [String(location._id)]),
      ),
    ).rejects.toMatchObject({ status: 403 });

    expect(await InviteModel.countDocuments()).toBe(0);
  });

  it('refuses a location that belongs to another business', async () => {
    const owner = await makeBusiness('Glow Salon');
    const other = await makeBusiness('Other Salon');
    const otherLocation = await addLocation(String(other.org._id), 'Other');

    await expect(
      inviteService.createInvite(
        owner.auth,
        createInput('new-person@test.example', [String(otherLocation._id)]),
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(await InviteModel.countDocuments()).toBe(0);
  });

  it('refuses an email that already has an account', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    await UserModel.create({
      orgId: owner.org._id,
      name: 'Already Here',
      email: 'existing@test.example',
      passwordHash: 'x'.repeat(30),
      role: 'staff',
    });

    await expect(
      inviteService.createInvite(
        owner.auth,
        createInput('existing@test.example', [String(location._id)]),
      ),
    ).rejects.toMatchObject({ status: 409 });

    expect(getTestOutbox()).toHaveLength(0);
  });

  it('refuses a second pending invitation for the same email', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    const input = createInput('new-person@test.example', [String(location._id)]);

    await inviteService.createInvite(owner.auth, input);
    await expect(inviteService.createInvite(owner.auth, input)).rejects.toMatchObject({
      status: 409,
    });
    expect(getTestOutbox()).toHaveLength(1);
  });

  it('expires an old pending invitation before creating a replacement', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    const email = 'new-person@test.example';
    const oldInvite = await seedInvite(
      owner.auth,
      [String(location._id)],
      email,
      'old-invite-token',
      { expiresAt: new Date(Date.now() - 1_000) },
    );

    const replacement = await inviteService.createInvite(
      owner.auth,
      createInput(email, [String(location._id)]),
    );

    expect(replacement.email).toBe(email);
    expect((await InviteModel.findById(oldInvite._id))?.status).toBe('expired');
    expect(await InviteModel.countDocuments({ email, status: 'pending' })).toBe(1);
  });
});

describe('listing and revoking invitations', () => {
  it('lists invitations newest first, shows expired status, and omits token fingerprints', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');

    await seedInvite(owner.auth, [String(location._id)], 'older@test.example', 'older-token');
    await new Promise((resolve) => setTimeout(resolve, 5));
    await seedInvite(owner.auth, [String(location._id)], 'expired@test.example', 'expired-token', {
      expiresAt: new Date(Date.now() - 1_000),
    });

    const invites = await inviteService.listInvites(owner.auth);

    expect(invites.map((invite) => invite.email)).toEqual([
      'expired@test.example',
      'older@test.example',
    ]);
    expect(invites[0].status).toBe('expired');
    expect(invites[0]).not.toHaveProperty('tokenHash');
  });

  it('revokes a pending invitation', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    const invite = await seedInvite(
      owner.auth,
      [String(location._id)],
      'new-person@test.example',
      'invite-token',
    );

    await inviteService.revokeInvite(owner.auth, String(invite._id));

    expect((await InviteModel.findById(invite._id))?.status).toBe('revoked');
  });

  it('does not revoke another business’s invitation or an invitation already accepted', async () => {
    const owner = await makeBusiness('Glow Salon');
    const other = await makeBusiness('Other Salon');
    const ownerLocation = await addLocation(String(owner.org._id), 'Main');
    const otherLocation = await addLocation(String(other.org._id), 'Other');

    const otherInvite = await seedInvite(
      other.auth,
      [String(otherLocation._id)],
      'other@test.example',
      'other-token',
    );
    const acceptedInvite = await seedInvite(
      owner.auth,
      [String(ownerLocation._id)],
      'accepted@test.example',
      'accepted-token',
      { status: 'accepted' },
    );

    await expect(
      inviteService.revokeInvite(owner.auth, String(otherInvite._id)),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      inviteService.revokeInvite(owner.auth, String(acceptedInvite._id)),
    ).rejects.toMatchObject({ status: 404 });

    expect((await InviteModel.findById(otherInvite._id))?.status).toBe('pending');
    expect((await InviteModel.findById(acceptedInvite._id))?.status).toBe('accepted');
  });
});

describe('accepting invitations', () => {
  it('creates a verified account and signed-in session for a valid invitation', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    const email = 'new-person@test.example';
    await inviteService.createInvite(
      owner.auth,
      createInput(email, [String(location._id)], 'manager'),
    );

    const result = await inviteService.acceptInvite(
      { token: lastEmailToken(), name: 'New Person', password: 'Strong-password-1' },
      { ip: '192.0.2.1', userAgent: 'Test browser' },
    );

    expect(result.user).toMatchObject({
      name: 'New Person',
      email,
      role: 'manager',
      orgId: String(owner.org._id),
      emailVerified: true,
      locationIds: [String(location._id)],
    });

    const user = await UserModel.findById(result.user.id);
    expect(user?.emailVerified).toBe(true);

    const session = await SessionModel.findOne({ userId: result.user.id });
    expect(session?.tokenHash).toBe(hashToken(result.refreshToken));
    expect(session?.ip).toBe('192.0.2.1');
    expect(session?.userAgent).toBe('Test browser');

    const invite = await InviteModel.findOne({ email });
    expect(invite?.status).toBe('accepted');
    expect(String(invite?.acceptedByUserId)).toBe(result.user.id);
  });

  it('rejects a made-up invitation token', async () => {
    await expect(
      inviteService.acceptInvite(
        { token: 'not-a-real-token', name: 'New Person', password: 'Strong-password-1' },
        {},
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejects an expired invitation token', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    await seedInvite(
      owner.auth,
      [String(location._id)],
      'new-person@test.example',
      'expired-token',
      { expiresAt: new Date(Date.now() - 1_000) },
    );

    await expect(
      inviteService.acceptInvite(
        { token: 'expired-token', name: 'New Person', password: 'Strong-password-1' },
        {},
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('does not allow an accepted invitation to be used again', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    await inviteService.createInvite(
      owner.auth,
      createInput('new-person@test.example', [String(location._id)]),
    );
    const token = lastEmailToken();
    const input = { token, name: 'New Person', password: 'Strong-password-1' };

    await inviteService.acceptInvite(input, {});
    await expect(inviteService.acceptInvite(input, {})).rejects.toMatchObject({ status: 400 });
    expect(await UserModel.countDocuments({ email: 'new-person@test.example' })).toBe(1);
  });

  it('allows only one of two simultaneous attempts to accept the same invitation', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    await inviteService.createInvite(
      owner.auth,
      createInput('new-person@test.example', [String(location._id)]),
    );
    const input = {
      token: lastEmailToken(),
      name: 'New Person',
      password: 'Strong-password-1',
    };

    const results = await Promise.allSettled([
      inviteService.acceptInvite(input, {}),
      inviteService.acceptInvite(input, {}),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await UserModel.countDocuments({ email: 'new-person@test.example' })).toBe(1);
    expect(await SessionModel.countDocuments()).toBe(1);
  });

  it('keeps only locations that still exist when the invitation is accepted', async () => {
    const owner = await makeBusiness('Glow Salon');
    const keep = await addLocation(String(owner.org._id), 'Keep');
    const remove = await addLocation(String(owner.org._id), 'Remove');
    await inviteService.createInvite(
      owner.auth,
      createInput('new-person@test.example', [String(keep._id), String(remove._id)]),
    );
    await LocationModel.deleteOne({ _id: remove._id });

    const result = await inviteService.acceptInvite(
      { token: lastEmailToken(), name: 'New Person', password: 'Strong-password-1' },
      {},
    );

    expect(result.user.locationIds).toEqual([String(keep._id)]);
  });

  it('revokes the invitation when none of its locations still exist', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Remove');
    await inviteService.createInvite(
      owner.auth,
      createInput('new-person@test.example', [String(location._id)]),
    );
    const token = lastEmailToken();
    await LocationModel.deleteOne({ _id: location._id });

    await expect(
      inviteService.acceptInvite({ token, name: 'New Person', password: 'Strong-password-1' }, {}),
    ).rejects.toMatchObject({ status: 400 });

    expect((await InviteModel.findOne({ email: 'new-person@test.example' }))?.status).toBe(
      'revoked',
    );
    expect(await UserModel.countDocuments({ email: 'new-person@test.example' })).toBe(0);
  });

  it('reopens the invitation if that email gets an account before acceptance', async () => {
    const owner = await makeBusiness('Glow Salon');
    const location = await addLocation(String(owner.org._id), 'Main');
    await inviteService.createInvite(
      owner.auth,
      createInput('new-person@test.example', [String(location._id)]),
    );
    const token = lastEmailToken();

    await UserModel.create({
      orgId: owner.org._id,
      name: 'Already Here',
      email: 'new-person@test.example',
      passwordHash: 'x'.repeat(30),
      role: 'staff',
    });

    await expect(
      inviteService.acceptInvite({ token, name: 'New Person', password: 'Strong-password-1' }, {}),
    ).rejects.toMatchObject({ status: 409 });

    expect((await InviteModel.findOne({ email: 'new-person@test.example' }))?.status).toBe(
      'pending',
    );
  });
});
