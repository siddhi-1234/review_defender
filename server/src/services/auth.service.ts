/* This is the real work of authentication:
register creates a business and its first owner. If the user can't 
be saved, it deletes the empty business again.
login gives the same error for a wrong password, an unknown email 
and a switched-off account. It also does a pretend password check 
when the email doesn't exist, so timing gives nothing away.
refresh swaps the old refresh token for a new one, and the old one 
stops working at once.
logout ends the session on this device.
getMe returns the signed-in person. Owners get all their business's 
locations, and managers and staff get only their assigned ones. */


import type { HydratedDocument } from 'mongoose';
import type { AuthUser, LoginInput, RegisterInput, Role } from '@rd/shared';
import { env } from '../config/env.js';
import { LocationModel, OrganizationModel, SessionModel, UserModel } from '../models/index.js';
import type { UserDoc } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import {
    createOpaqueToken,
    hashToken,
    refreshTokenExpiry,
    signAccessToken,
} from '../utils/tokens.js';

// The "service" holds the real work of signing up, logging in and staying signed in.
// The routes (part B) only pass data in and out. Keeping the work here makes it easy to test.

// Facts about the request that we save with a session (shown later in a "your devices" list).
export interface RequestMeta {
    ip?: string;
    userAgent?: string;
}

// What a successful sign-up, login or refresh gives back.
export interface AuthResult {
    user: AuthUser;
    accessToken: string; // short-lived (15 minutes)
    refreshToken: string; // long-lived (30 days); the route decides how to hand it to the client
}

type UserRecord = HydratedDocument<UserDoc>;

// One generic message for every login problem, so an attacker cannot tell
// "this email does not exist" from "the password is wrong".
const LOGIN_FAILED = 'Incorrect email or password.';
const SESSION_EXPIRED = 'Your session has expired. Please sign in again.';

// How long the "confirm your email" link stays valid.
const EMAIL_VERIFY_HOURS = 24;

// Turns a user from the database into the safe version the website may see (no password, no tokens).
async function toAuthUser(user: UserRecord): Promise<AuthUser> {
    // Owners work with every location of their business, so we read them from the database.
    // Managers and staff only see the locations that were assigned to them.
    const locationIds =
        user.role === 'owner'
            ? (await LocationModel.find({ orgId: user.orgId }).select('_id').lean()).map((l) => String(l._id))
            : user.locationIds.map(String);

    return {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role as Role,
        orgId: String(user.orgId),
        emailVerified: user.emailVerified,
        locationIds,
    };
}

// Starts a new signed-in session on one device: saves the fingerprint of a new refresh token
// and makes a new access token.
async function issueSession(user: UserRecord, meta: RequestMeta): Promise<AuthResult> {
    const refresh = createOpaqueToken();
    await SessionModel.create({
        userId: user._id,
        orgId: user.orgId,
        tokenHash: refresh.tokenHash, // we save only the fingerprint, never the token itself
        expiresAt: refreshTokenExpiry(),
        userAgent: meta.userAgent?.slice(0, 300),
        ip: meta.ip?.slice(0, 64),
    });
    const accessToken = signAccessToken({
        userId: String(user._id),
        orgId: String(user.orgId),
        role: user.role as Role,
    });
    return { user: await toAuthUser(user), accessToken, refreshToken: refresh.token };
}

// MongoDB reports "this value already exists" with the error code 11000.
function isDuplicateKeyError(err: unknown): boolean {
    return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

// ---------- Sign up ----------

// Creates a new business AND its first user, who becomes the owner, then signs them in.
export async function register(input: RegisterInput, meta: RequestMeta): Promise<AuthResult> {
    // Friendly early check. (The unique index on email is the real guard; see the catch below.)
    if (await UserModel.exists({ email: input.email })) {
        throw AppError.conflict('An account with this email already exists. Please sign in instead.');
    }

    const passwordHash = await hashPassword(input.password);
    const organization = await OrganizationModel.create({ name: input.organizationName });
    const verify = createOpaqueToken();

    let user: UserRecord;
    try {
        user = await UserModel.create({
            orgId: organization._id,
            name: input.name,
            email: input.email,
            passwordHash,
            role: 'owner', // the person who creates a business is always its owner
            emailVerifyTokenHash: verify.tokenHash,
            emailVerifyExpiresAt: new Date(Date.now() + EMAIL_VERIFY_HOURS * 60 * 60 * 1000),
        });
    } catch (err) {
        // The user could not be saved, so remove the organisation we just made. Otherwise an empty
        // business would be left behind.
        await OrganizationModel.deleteOne({ _id: organization._id });
        if (isDuplicateKeyError(err)) {
            // Someone else signed up with the same email at the very same moment.
            throw AppError.conflict('An account with this email already exists. Please sign in instead.');
        }
        throw err;
    }

    // The real email is sent in step 1.6. Until then, in development only, we print the link so you
    // can test it. It is never printed on a real server.
    if (!env.isProd) {
        const link = `${env.corsOrigins[0]}/verify-email?token=${verify.token}`;
        logger.info({ link }, 'DEV ONLY - email confirmation link (the real email arrives in step 1.6)');
    }

    return issueSession(user, meta);
}

// ---------- Login ----------

// A pretend hash. When the email does not exist we still do a password check against this one, so
// "unknown email" takes about as long as "wrong password" and timing gives nothing away.
let dummyHash: Promise<string> | undefined;
function getDummyHash(): Promise<string> {
    dummyHash ??= hashPassword('not-a-real-password-1');
    return dummyHash;
}

export async function login(input: LoginInput, meta: RequestMeta): Promise<AuthResult> {
    // passwordHash is hidden by default, so we must ask for it with "+passwordHash".
    const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');

    const passwordMatches = await verifyPassword(input.password, user?.passwordHash ?? (await getDummyHash()));

    // Same message for: no such email, wrong password, or a person who was switched off.
    if (!user || !passwordMatches || !user.isActive) {
        throw AppError.unauthorized(LOGIN_FAILED);
    }

    await UserModel.updateOne({ _id: user._id }, { lastLoginAt: new Date() });
    return issueSession(user, meta);
}

// ---------- Staying signed in ----------

// Swaps a refresh token for a new access token AND a new refresh token ("rotation").
// The old refresh token stops working at once, so a stolen copy is useful only until the real
// owner refreshes next.
export async function refresh(refreshToken: string, meta: RequestMeta): Promise<AuthResult> {
    const session = await SessionModel.findOne({ tokenHash: hashToken(refreshToken) });

    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
        throw AppError.unauthorized(SESSION_EXPIRED);
    }

    // "Claim" the session by deleting it. If two requests arrive with the same token at the same
    // moment, the database lets only ONE of them delete it (deletedCount is 1). The other gets 0
    // and is refused, so one token can never create two new sessions.
    const claimed = await SessionModel.deleteOne({ _id: session._id });
    if (claimed.deletedCount !== 1) throw AppError.unauthorized(SESSION_EXPIRED);

    const user = await UserModel.findById(session.userId);
    if (!user || !user.isActive) throw AppError.unauthorized(SESSION_EXPIRED);

    return issueSession(user, meta);
}

// ---------- Logout and "who am I" ----------

// Ends the session of this device. Always succeeds, even if the token was unknown or already used.
export async function logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    await SessionModel.deleteOne({ tokenHash: hashToken(refreshToken) });
}

// Returns the signed-in person's details (used by the website on every page load).
export async function getMe(userId: string): Promise<AuthUser> {
    const user = await UserModel.findById(userId);
    if (!user || !user.isActive) throw AppError.unauthorized();
    return toAuthUser(user);
}