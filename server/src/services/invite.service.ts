/* It is the same service, with the seven problems fixed. The main changes:
It refuses an email that already has an account.
It marks old, unused invitations as expired so the email can be invited again.
It answers 409 ("already exists") instead of crashing on duplicates.
It uses a single update to claim an invitation, so a link can only ever
work once.
It never removes the token from the record, because the database only 
allows one record to lack it.
It drops locations that were deleted in the meantime.
It marks the person's email as verified */

import type { HydratedDocument } from 'mongoose';
import type { AcceptInviteInput, CreateInviteInput, InviteDto } from '@rd/shared';
import {
  InviteModel,
  LocationModel,
  OrganizationModel,
  SessionModel,
  UserModel,
} from '../models/index.js';
import type { InviteDoc, UserDoc } from '../models/index.js';
import type { AuthContext } from '../middleware/authenticate.js';
import type { AuthResult } from './auth.service.js';
import { AppError } from '../utils/AppError.js';
import { hashPassword } from '../utils/password.js';
import {
  createOpaqueToken,
  hashToken,
  refreshTokenExpiry,
  signAccessToken,
} from '../utils/tokens.js';
import { sendInvitationEmail } from './email.service.js';

// How long an invitation link stays valid.
const INVITE_DAYS = 7;

type UserRecord = HydratedDocument<UserDoc>;
type InviteRecord = HydratedDocument<InviteDoc>;

// MongoDB reports "this value already exists" with the error code 11000.
function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

// Converts an invitation document into the safe public shape (the secret token is never included).
function toInviteDto(invite: InviteRecord): InviteDto {
  return {
    id: String(invite._id),
    email: invite.email,
    role: invite.role as 'manager' | 'staff',
    locationIds: invite.locationIds.map(String),
    status: invite.status as InviteDto['status'],
    expiresAt: invite.expiresAt.toISOString(),
    createdAt: invite.createdAt.toISOString(),
  };
}

// ---------- Create ----------

// An owner invites a manager or staff member to join the business.
export async function createInvite(
  auth: AuthContext,
  input: CreateInviteInput,
): Promise<InviteDto> {
  if (auth.role !== 'owner') {
    throw AppError.forbidden();
  }

  // Keep each location only once, even if the same one was sent twice.
  const locationIds = [...new Set(input.locationIds)];

  // Every chosen location must belong to the owner's OWN business.
  const locations = await LocationModel.find({ _id: { $in: locationIds }, orgId: auth.orgId })
    .select('_id')
    .lean();
  if (locations.length !== locationIds.length) {
    throw AppError.badRequest('Every selected location must belong to your business.');
  }

  // Someone who already has an account cannot be invited: they would not be able to accept.
  if (await UserModel.exists({ email: input.email })) {
    throw AppError.conflict('This email already has an account. Ask them to sign in instead.');
  }

  // An invitation that ran out of time stays "pending" in the database. Mark old ones as expired,
  // otherwise they would block a new invitation for the same email forever.
  await InviteModel.updateMany(
    { orgId: auth.orgId, email: input.email, status: 'pending', expiresAt: { $lte: new Date() } },
    { $set: { status: 'expired' } },
  );

  if (await InviteModel.exists({ orgId: auth.orgId, email: input.email, status: 'pending' })) {
    throw AppError.conflict('A pending invitation already exists for this email.');
  }

  const organization = await OrganizationModel.findById(auth.orgId);
  if (!organization) {
    throw AppError.notFound('Business not found.');
  }

  const inviter = await UserModel.findById(auth.userId);
  if (!inviter || !inviter.isActive) {
    throw AppError.unauthorized();
  }

  // The secret link token: we email the token and save only its fingerprint.
  const { token, tokenHash } = createOpaqueToken();

  let invite: InviteRecord;
  try {
    invite = await InviteModel.create({
      orgId: auth.orgId,
      inviterId: auth.userId,
      email: input.email,
      role: input.role,
      locationIds,
      tokenHash,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
    });
  } catch (err) {
    // Two owners invited the same email at the very same moment.
    if (isDuplicateKeyError(err)) {
      throw AppError.conflict('A pending invitation already exists for this email.');
    }
    throw err;
  }

  await sendInvitationEmail(
    { email: input.email },
    inviter.name,
    organization.name,
    token,
    INVITE_DAYS,
  );

  return toInviteDto(invite);
}

// ---------- List ----------

// All invitations of the owner's business, newest first.
export async function listInvites(auth: AuthContext): Promise<InviteDto[]> {
  if (auth.role !== 'owner') {
    throw AppError.forbidden();
  }

  const invites = await InviteModel.find({ orgId: auth.orgId }).sort({ createdAt: -1 }).lean();

  return invites.map((invite) => ({
    id: String(invite._id),
    email: invite.email,
    role: invite.role as 'manager' | 'staff',
    locationIds: invite.locationIds.map(String),
    // A pending invitation whose time has run out is shown as "expired".
    status:
      invite.status === 'pending' && invite.expiresAt.getTime() <= Date.now()
        ? 'expired'
        : (invite.status as InviteDto['status']),
    expiresAt: invite.expiresAt.toISOString(),
    createdAt: invite.createdAt.toISOString(),
  }));
}

// ---------- Revoke ----------

// The owner cancels an invitation that has not been used yet.
export async function revokeInvite(auth: AuthContext, inviteId: string): Promise<void> {
  if (auth.role !== 'owner') {
    throw AppError.forbidden();
  }

  // Only a pending invitation of THIS business can be cancelled; anything else looks like "not found".
  const result = await InviteModel.updateOne(
    { _id: inviteId, orgId: auth.orgId, status: 'pending' },
    { $set: { status: 'revoked' } },
  );
  if (result.modifiedCount !== 1) {
    throw AppError.notFound('Invitation not found.');
  }
}

// ---------- Accept ----------

// The invited person opens the link, chooses a name and password, and is signed in.
export async function acceptInvite(
  input: AcceptInviteInput,
  meta: { ip?: string; userAgent?: string },
): Promise<AuthResult> {
  const tokenHash = hashToken(input.token);

  // "Claim" the invitation: switch it from pending to accepted in ONE step. If two people open the
  // link at the same moment, only one update changes anything (modifiedCount is 1), so the link
  // works only once. The token is NOT removed from the record: the unique token index would
  // break if several records had no token, and status "accepted" already blocks reuse.
  const claimed = await InviteModel.updateOne(
    { tokenHash, status: 'pending', expiresAt: { $gt: new Date() } },
    { $set: { status: 'accepted' } },
  );
  if (claimed.modifiedCount !== 1) {
    throw AppError.badRequest('This invitation link is not valid or has expired.');
  }

  const invite = await InviteModel.findOne({ tokenHash });
  if (!invite) {
    throw AppError.badRequest('This invitation link is not valid or has expired.');
  }
  const role = invite.role as 'manager' | 'staff';

  // The owner may have deleted a location after sending the invitation. Keep only locations that
  // still exist in this business.
  const stillThere = await LocationModel.find({
    _id: { $in: invite.locationIds },
    orgId: invite.orgId,
  })
    .select('_id')
    .lean();
  if (stillThere.length === 0) {
    // Nothing is left to give this person access to, so this invitation can never work.
    await InviteModel.updateOne({ _id: invite._id }, { $set: { status: 'revoked' } });
    throw AppError.badRequest(
      'The locations for this invitation no longer exist. Please ask for a new invitation.',
    );
  }
  const locationIds = stillThere.map((l) => l._id);

  let user: UserRecord;
  try {
    user = await UserModel.create({
      orgId: invite.orgId,
      name: input.name,
      email: invite.email,
      passwordHash: await hashPassword(input.password),
      role,
      locationIds,
      // The person received the link at this address, so the address is confirmed already.
      emailVerified: true,
    });
  } catch (err) {
    // The account could not be created: open the invitation again so the link still works.
    await InviteModel.updateOne(
      { _id: invite._id, status: 'accepted' },
      { $set: { status: 'pending' } },
    );
    if (isDuplicateKeyError(err)) {
      throw AppError.conflict('An account with this email already exists. Please sign in instead.');
    }
    throw err;
  }

  await InviteModel.updateOne({ _id: invite._id }, { $set: { acceptedByUserId: user._id } });

  // Sign the new person in, the same way login does (see auth.service.ts).
  const refresh = createOpaqueToken();
  await SessionModel.create({
    userId: user._id,
    orgId: user.orgId,
    tokenHash: refresh.tokenHash,
    expiresAt: refreshTokenExpiry(),
    userAgent: meta.userAgent?.slice(0, 300),
    ip: meta.ip?.slice(0, 64),
  });

  const accessToken = signAccessToken({
    userId: String(user._id),
    orgId: String(user.orgId),
    role,
  });

  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role,
      orgId: String(user.orgId),
      emailVerified: user.emailVerified,
      locationIds: locationIds.map(String),
    },
    accessToken,
    refreshToken: refresh.token,
  };
}
