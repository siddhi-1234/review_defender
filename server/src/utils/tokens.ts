import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { ROLES, type Role } from '@rd/shared';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

// How long a login stays valid.
// The ACCESS token is short-lived (15 minutes): if someone steals it, it stops working soon.
// The REFRESH token is long-lived (30 days): it quietly asks for a new access token, so the
// person does not have to type the password again every 15 minutes.
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 30;

// The name of our server, written inside every access token so we only accept tokens made by us.
const ISSUER = 'review-defender-api';

// What we put inside an access token: who the person is, which business and which role.
// We keep it small. Locations are looked up in the database on each request so that a change
// of the person's locations takes effect immediately.
export interface AccessTokenPayload {
    userId: string;
    orgId: string;
    role: Role;
}

// Creates a signed access token (a JWT). The signature proves that WE created it and that
// nobody changed the text inside afterwards.
export function signAccessToken(payload: AccessTokenPayload): string {
    return jwt.sign({ orgId: payload.orgId, role: payload.role }, env.JWT_ACCESS_SECRET, {
        algorithm: 'HS256',
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        issuer: ISSUER,
        subject: payload.userId, // the standard place for "who is this token about"
    });
}

// Checks an access token and returns what is inside it.
// Any problem (changed, expired, made by someone else, wrong shape) gives the same
// "please sign in again" error, so an attacker learns nothing from the message.
export function verifyAccessToken(token: string): AccessTokenPayload {
    try {
        // Only accept the one signing method we use; this blocks "alg: none" tricks.
        const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
            algorithms: ['HS256'],
            issuer: ISSUER,
        });
        // jwt.verify can return plain text; ours is always an object with these three fields.
        if (
            typeof decoded === 'string' ||
            typeof decoded.sub !== 'string' ||
            typeof decoded.orgId !== 'string' ||
            !ROLES.includes(decoded.role)
        ) {
            throw new Error('Unexpected token content');
        }
        return { userId: decoded.sub, orgId: decoded.orgId, role: decoded.role as Role };
    } catch {
        throw AppError.unauthorized('Your session has expired. Please sign in again.');
    }
}

// Turns any token text into a fixed-length fingerprint (SHA-256). We store only the
// fingerprint in the database, so a stolen database cannot be used to sign in.
export function hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

// Makes a random, unguessable token for refresh sessions, email links, password resets and
// invitations. "token" goes to the person; "tokenHash" is what we save in the database.
export function createOpaqueToken(): { token: string; tokenHash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, tokenHash: hashToken(token) };
}

// The date and time when a refresh token created now should stop working.
export function refreshTokenExpiry(from: Date = new Date()): Date {
    return new Date(from.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}