import type { HydratedDocument } from 'mongoose';
import type { CreateInviteInput, AcceptInviteInput, InviteDto } from '@rd/shared';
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

const INVITE_DAYS = 7;
type UserRecord = HydratedDocument<UserDoc>;
type InviteRecord = HydratedDocument<InviteDoc>;

// Converts an invitation document into the safe public shape.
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

// Creates an invitation for a manager or staff member.
export async function createInvite(
  auth: AuthContext,
  input: CreateInviteInput,
): Promise<InviteDto> {
  if (auth.role !== 'owner') {
    throw AppError.forbidden();
  }

  const locations = await LocationModel.find({
    _id: { $in: input.locationIds },
    orgId: auth.orgId,
  }).select('_id');

  if (locations.length !== new Set(input.locationIds).size) {
    throw AppError.badRequest('Every selected location must belong to your business.');
  }

  const existing = await InviteModel.findOne({
    orgId: auth.orgId,
    email: input.email,
    status: 'pending',
  });

  if (existing) {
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

  const { token, tokenHash } = createOpaqueToken();
  const invite = await InviteModel.create({
    orgId: auth.orgId,
    inviterId: auth.userId,
    email: input.email,
    role: input.role,
    locationIds: input.locationIds,
    tokenHash,
    expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
  });

  await sendInvitationEmail(
    { name: inviter.name, email: input.email },
    organization.name,
    token,
    INVITE_DAYS,
  );

  return toInviteDto(invite);
}

// Lists all invitations of the signed-in person's business.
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
    status:
      invite.status === 'pending' && invite.expiresAt.getTime() <= Date.now()
        ? 'expired'
        : (invite.status as InviteDto['status']),
    expiresAt: invite.expiresAt.toISOString(),
    createdAt: invite.createdAt.toISOString(),
  }));
}

// Cancels a pending invitation.
export async function revokeInvite(auth: AuthContext, inviteId: string): Promise<void> {
  if (auth.role !== 'owner') {
    throw AppError.forbidden();
  }

  const invite = await InviteModel.findOneAndUpdate(
    {
      _id: inviteId,
      orgId: auth.orgId,
      status: 'pending',
    },
    { $set: { status: 'revoked' } },
  );

  if (!invite) {
    throw AppError.notFound('Invitation not found.');
  }
}

// Accepts an invitation and signs the new person in.
export async function acceptInvite(
  input: AcceptInviteInput,
  meta: { ip?: string; userAgent?: string },
): Promise<AuthResult> {
  const invite = await InviteModel.findOneAndUpdate(
    {
      tokenHash: hashToken(input.token),
      status: 'pending',
      expiresAt: { $gt: new Date() },
    },
    {
      $set: { status: 'accepted' },
      $unset: { tokenHash: 1 },
    },
  );

  if (!invite) {
    throw AppError.badRequest('This invitation link is not valid or has expired.');
  }

  let user: UserRecord;
  try {
    user = await UserModel.create({
      orgId: invite.orgId,
      name: input.name,
      email: invite.email,
      passwordHash: await hashPassword(input.password),
      role: invite.role,
      locationIds: invite.locationIds,
      emailVerified: false,
    });
  } catch (error) {
    await InviteModel.updateOne(
      { _id: invite._id, status: 'accepted' },
      {
        $set: {
          status: 'pending',
          tokenHash: hashToken(input.token),
        },
      },
    );
    throw error;
  }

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
    role: invite.role as 'manager' | 'staff',
  });

  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: invite.role as 'manager' | 'staff',
      orgId: String(user.orgId),
      emailVerified: user.emailVerified,
      locationIds: invite.locationIds.map(String),
    },
    accessToken,
    refreshToken: refresh.token,
  };
}
