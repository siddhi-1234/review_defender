import { z } from 'zod';

// The three roles a person can have inside a business (see PRD section 5.7).
//  owner   : full access to the business, billing, locations and team
//  manager : works with reviews, replies and customers of the locations assigned to them
//  staff   : adds customers and sees request status
export const ROLES = ['owner', 'manager', 'staff'] as const;
export type Role = (typeof ROLES)[number];
export const roleSchema = z.enum(ROLES);

// Roles that can be given through an invitation. The owner is always the person who
// created the business, so nobody can be invited as an owner.
export const INVITE_ROLES = ['manager', 'staff'] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];
export const inviteRoleSchema = z.enum(INVITE_ROLES);