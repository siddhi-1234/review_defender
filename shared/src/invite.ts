import { z } from 'zod';
import { emailSchema, objectIdSchema, passwordSchema, personNameSchema } from './common';
import { inviteRoleSchema } from './roles';
import type { InviteRole } from './roles';

// ---------- What the website SENDS to the server ----------

// An owner invites a colleague. The invitation says WHO (email), WHAT they may do (role)
// and WHERE they work (locations). The owner role is not allowed here: see roles.ts.
export const createInviteSchema = z.object({
    email: emailSchema,
    role: inviteRoleSchema,
    // Managers and staff always work at specific locations, so at least one must be chosen.
    // The server will also check that these locations belong to the owner's own business.
    locationIds: z.array(objectIdSchema).min(1, 'Choose at least one location.').max(50),
});
export type CreateInviteInput = z.infer<typeof createInviteSchema>;

// The invited person opens the link from the email and sets their own name and password.
export const acceptInviteSchema = z.object({
    token: z.string().min(1, 'The invitation link is not valid.'),
    name: personNameSchema,
    password: passwordSchema,
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

// ---------- What the server SENDS back ----------

// Where an invitation stands:
//  pending  : sent, not used yet
//  accepted : the person created their account
//  expired  : the link is too old
//  revoked  : the owner cancelled it
export const INVITE_STATUSES = ['pending', 'accepted', 'expired', 'revoked'] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

// An invitation as the server sends it back (the secret token is never included).
export interface InviteDto {
    id: string;
    email: string;
    role: InviteRole;
    locationIds: string[];
    status: InviteStatus;
    expiresAt: string; // date and time as text
    createdAt: string;
}