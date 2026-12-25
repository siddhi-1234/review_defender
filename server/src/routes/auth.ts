/* Sign-up and login pass through the rate limiters first. Then the data
is checked against our shared rules, so bad data never reaches the 
service.
For the website, the tokens go into httpOnly cookies. The refresh 
token is never put in the body, so scripts on the page cannot read it.
For the mobile app (header X-Client-Type: mobile), both tokens come 
in the body. */

import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@rd/shared';
import { authenticate, getAuth } from '../middleware/authenticate.js';
import { emailActionLimiter, loginLimiter, registerLimiter, tokenLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import * as accountService from '../services/account.service.js';
import { recordAuditEvent } from '../services/audit.service.js';
import * as authService from '../services/auth.service.js';
import type { AuthResult, RequestMeta } from '../services/auth.service.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { clearAuthCookies, readRefreshToken, setAuthCookies } from '../utils/cookies.js';

// The sign-in routes. They only pass data in and out; the real work is in auth.service.ts.
export const authRouter = Router();

// The mobile app has no cookies. It says so with the header "X-Client-Type: mobile" and then
// gets its tokens in the response body (and sends the refresh token in the request body).
export const isMobileClient = (req: Request) => req.get('x-client-type') === 'mobile';

// Facts about the caller, saved with the login session.
export const requestMeta = (req: Request): RequestMeta => ({ ip: req.ip, userAgent: req.get('user-agent') });

// Sends the result of a sign-in back to the caller.
//  Website: both tokens travel in httpOnly cookies. The body has only the person and the short
//           access token, so scripts in the page can never read the long-lived refresh token.
//  Mobile app: no cookies; both tokens are in the body.
export function sendSession(req: Request, res: Response, status: number, result: AuthResult) {
  if (isMobileClient(req)) {
    return res
      .status(status)
      .json({ user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken });
  }
  setAuthCookies(res, result.accessToken, result.refreshToken);
  return res.status(status).json({ user: result.user, accessToken: result.accessToken });
}

// POST /api/v1/auth/register : create a business and its first owner, and sign them in.
authRouter.post(
  '/register',
  registerLimiter,
  validate({ body: registerSchema }),
  asyncHandler(async (req, res) => {
    const result = await authService.register(req.body, requestMeta(req));
    // The new person created the business themselves, so they are the actor.
    await recordAuditEvent({ orgId: result.user.orgId, actorId: result.user.id, action: 'user.registered', entity: 'user', entityId: result.user.id, ip: req.ip });
    sendSession(req, res, 201, result);
  }),
);

// POST /api/v1/auth/login : sign in with email and password.
authRouter.post(
  '/login',
  loginLimiter,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    sendSession(req, res, 200, await authService.login(req.body, requestMeta(req)));
  }),
);

// POST /api/v1/auth/refresh : swap the refresh token (cookie or body) for a new pair of tokens.
authRouter.post(
  '/refresh',
  validate({ body: refreshSchema }),
  asyncHandler(async (req, res) => {
    const token = readRefreshToken(req);
    if (!token) throw AppError.unauthorized();
    sendSession(req, res, 200, await authService.refresh(token, requestMeta(req)));
  }),
);

// POST /api/v1/auth/logout : end this session and clear the cookies. Safe to call twice.
authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await authService.logout(readRefreshToken(req));
    clearAuthCookies(res);
    res.status(204).end();
  }),
);

// GET /api/v1/auth/me : who is signed in right now.
authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ user: await authService.getMe(getAuth(req).userId) });
  }),
);

// ---------- Emails: confirm the address and reset a forgotten password ----------

// POST /api/v1/auth/verify-email : the person opened the "confirm your email" link.
authRouter.post(
  '/verify-email',
  tokenLimiter,
  validate({ body: verifyEmailSchema }),
  asyncHandler(async (req, res) => {
    const who = await accountService.verifyEmail(req.body.token);
    await recordAuditEvent({ orgId: who.orgId, actorId: who.userId, action: 'email.verified', entity: 'user', entityId: who.userId, ip: req.ip });
    res.json({ ok: true });
  }),
);

// POST /api/v1/auth/resend-verification : a signed-in person asks for a new confirmation email.
authRouter.post(
  '/resend-verification',
  emailActionLimiter,
  authenticate,
  asyncHandler(async (req, res) => {
    await accountService.resendVerification(getAuth(req).userId);
    res.json({ ok: true });
  }),
);

// POST /api/v1/auth/forgot-password : ask for a reset link.
// The answer is ALWAYS the same (status 202), whether or not the email has an account, so this
// page cannot be used to find out who is registered.
authRouter.post(
  '/forgot-password',
  emailActionLimiter,
  validate({ body: forgotPasswordSchema }),
  asyncHandler(async (req, res) => {
    await accountService.forgotPassword(req.body.email);
    res.status(202).json({ message: 'If an account with that email exists, we have sent a link to reset the password.' });
  }),
);

// POST /api/v1/auth/reset-password : choose a new password with the token from the email.
// All sessions of the person were ended, so we also clear the cookies of this browser.
authRouter.post(
  '/reset-password',
  tokenLimiter,
  validate({ body: resetPasswordSchema }),
  asyncHandler(async (req, res) => {
    const who = await accountService.resetPassword(req.body.token, req.body.password);
    // A password change is a sensitive action: the log says who it was and from where.
    await recordAuditEvent({ orgId: who.orgId, actorId: who.userId, action: 'password.reset', entity: 'user', entityId: who.userId, ip: req.ip });
    clearAuthCookies(res);
    res.status(204).end();
  }),
);
