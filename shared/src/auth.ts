import { z } from 'zod';
import { emailSchema, objectIdSchema, passwordSchema, personNameSchema } from './common';
import type { Role } from './roles';

// ---------- What the website or app SENDS to the server ----------

// Sign up: creates a new business (organisation) and its first user, who becomes the owner.
export const registerSchema = z.object({
    name: personNameSchema,
    email: emailSchema,
    password: passwordSchema,
    organizationName: z.string().trim().min(2, 'Please enter your business name.').max(120),
});
export type RegisterInput = z.infer<typeof registerSchema>;

// Login. We only check that a password was typed; the strength rules apply when it is created,
// and a wrong password is reported by the server without telling which part was wrong.
export const loginSchema = z.object({
    email: emailSchema,
    password: z.string().min(1, 'Please enter your password.').max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

// Ask for a new access token. The website sends the refresh token inside a cookie, so it is
// optional here; the future mobile app has no cookies and sends it in the body instead.
export const refreshSchema = z.object({
    refreshToken: z.string().min(1).optional(),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

// Confirm an email address with the token we sent by email.
export const verifyEmailSchema = z.object({
    token: z.string().min(1, 'The link is not valid.'),
});
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

// Step 1 of resetting a forgotten password: ask for a reset link.
export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

// Step 2: choose a new password using the token from the email.
export const resetPasswordSchema = z.object({
    token: z.string().min(1, 'The link is not valid.'),
    password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// ---------- What the server SENDS back ----------

// The signed-in person, as the website or app may see them (never includes the password).
export interface AuthUser {
    id: string;
    name: string;
    email: string;
    role: Role;
    orgId: string;
    emailVerified: boolean;
    // Locations this person may work with. Owners see all locations of their business.
    locationIds: string[];
}

// Reply to a successful register, login or refresh.
export interface AuthResponse {
    user: AuthUser;
    accessToken: string; // short-lived key sent with each request
    // The long-lived refresh token is placed in a secure cookie for the website;
    // it is also returned here so the mobile app (no cookies) can store it safely.
    refreshToken?: string;
}

// Kept for later steps that need to check ids coming from the URL.
export const idParamSchema = z.object({ id: objectIdSchema });
export type IdParam = z.infer<typeof idParamSchema>;