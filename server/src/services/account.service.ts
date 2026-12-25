import { SessionModel, UserModel } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { hashPassword } from '../utils/password.js';
import { createOpaqueToken, hashToken } from '../utils/tokens.js';
import { sendPasswordResetEmail, sendVerificationEmail } from './email.service.js';

// Everything about a person's account that works through a link in an email:
// confirming the email address, and resetting a forgotten password.

const VERIFY_HOURS = 24; // how long a "confirm your email" link works (same as at sign-up)
const RESET_MINUTES = 60; // how long a "reset your password" link works

// ---------- Confirm the email address ----------

// The person opened the link from the confirmation email.
// We look for the user whose saved fingerprint matches the token and has not expired, and mark the
// email as confirmed in ONE step. Doing it in one step means a link works only once, even when it
// is opened twice at the very same moment.
// It answers with the id of the person and of their business, so the route can write the audit log.
export async function verifyEmail(token: string): Promise<{ userId: string; orgId: string }> {
    const user = await UserModel.findOneAndUpdate(
        { emailVerifyTokenHash: hashToken(token), emailVerifyExpiresAt: { $gt: new Date() } },
        { $set: { emailVerified: true }, $unset: { emailVerifyTokenHash: 1, emailVerifyExpiresAt: 1 } },
    );
    if (!user) throw AppError.badRequest('This confirmation link is not valid or has expired.');
    return { userId: String(user._id), orgId: String(user.orgId) };
}

// A signed-in person asks for a new "confirm your email" message. The new link replaces the old one.
export async function resendVerification(userId: string): Promise<void> {
    const user = await UserModel.findById(userId);
    if (!user || !user.isActive) throw AppError.unauthorized();
    if (user.emailVerified) return; // already confirmed: nothing to do

    const { token, tokenHash } = createOpaqueToken();
    await UserModel.updateOne(
        { _id: user._id },
        { emailVerifyTokenHash: tokenHash, emailVerifyExpiresAt: new Date(Date.now() + VERIFY_HOURS * 60 * 60 * 1000) },
    );
    await sendVerificationEmail(user, token, VERIFY_HOURS);
}

// ---------- Forgot password ----------

// Step 1: the person typed their email on the "forgot password" page.
// This function says NOTHING about whether the email has an account, and the route always gives
// the same answer, so the page cannot be used to find out who is registered.
export async function forgotPassword(email: string): Promise<void> {
    const user = await UserModel.findOne({ email });
    if (!user || !user.isActive) return;

    // Saving a new fingerprint replaces the old one, so only the newest link works.
    const { token, tokenHash } = createOpaqueToken();
    await UserModel.updateOne(
        { _id: user._id },
        { resetTokenHash: tokenHash, resetExpiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000) },
    );
    // We do NOT wait for the email to be sent. That keeps the answer equally fast for emails that
    // have an account and emails that do not. sendPasswordResetEmail never throws.
    void sendPasswordResetEmail(user, token, RESET_MINUTES);
}

// Step 2: the person opened the link and typed a new password.
// It answers with the id of the person and of their business, so the route can write the audit log.
export async function resetPassword(token: string, newPassword: string): Promise<{ userId: string; orgId: string }> {
    // Hash first, so a password that is too long is refused before the link is used up.
    const passwordHash = await hashPassword(newPassword);

    // Use the link and save the new password in ONE step (single use, even if opened twice at once).
    const user = await UserModel.findOneAndUpdate(
        { resetTokenHash: hashToken(token), resetExpiresAt: { $gt: new Date() }, isActive: true },
        { $set: { passwordHash }, $unset: { resetTokenHash: 1, resetExpiresAt: 1 } },
    );
    if (!user) throw AppError.badRequest('This password reset link is not valid or has expired.');

    // Whoever knew the old password (maybe a thief) is signed out everywhere.
    await SessionModel.deleteMany({ userId: user._id });
    return { userId: String(user._id), orgId: String(user.orgId) };
}