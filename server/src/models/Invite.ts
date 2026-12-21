/* Creates the database model for invitations, including the inviter, 
tenant, email, role, locations, expiry, status and hidden token 
fingerprint. */

import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';
import { INVITE_ROLES } from '@rd/shared';

// An invitation lets a manager or staff member join one business.
// The secret link token is never saved; only its SHA-256 fingerprint is stored.
const inviteSchema = new Schema(
  {
    orgId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    inviterId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    role: {
      type: String,
      enum: [...INVITE_ROLES],
      required: true,
    },
    locationIds: {
      type: [Schema.Types.ObjectId],
      ref: 'Location',
      required: true,
      validate: {
        validator: (ids: unknown[]) => ids.length > 0 && ids.length <= 50,
        message: 'Choose at least one location.',
      },
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'expired', 'revoked'],
      default: 'pending',
      required: true,
    },
    acceptedByUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true },
);

// Speeds up listing invitations for one business.
inviteSchema.index({ orgId: 1, status: 1, createdAt: -1 });

// Do not create two pending invitations for the same email in one business.
inviteSchema.index(
  { orgId: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'pending' },
  },
);

export type InviteDoc = InferSchemaType<typeof inviteSchema>;
export const InviteModel = model('Invite', inviteSchema);
