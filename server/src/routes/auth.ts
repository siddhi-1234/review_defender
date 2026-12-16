/* Sign-up and login pass through the rate limiters first. Then the data
is checked against our shared rules, so bad data never reaches the 
service.
For the website, the tokens go into httpOnly cookies. The refresh 
token is never put in the body, so scripts on the page cannot read it.
For the mobile app (header X-Client-Type: mobile), both tokens come 
in the body. */


import { Router } from 'express';
import type { Request, Response } from 'express';
import { loginSchema, refreshSchema, registerSchema } from '@rd/shared';
import { authenticate, getAuth } from '../middleware/authenticate.js';
import { loginLimiter, registerLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import * as authService from '../services/auth.service.js';
import type { AuthResult, RequestMeta } from '../services/auth.service.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { clearAuthCookies, readRefreshToken, setAuthCookies } from '../utils/cookies.js';

// The sign-in routes. They only pass data in and out; the real work is in auth.service.ts.
export const authRouter = Router();

// The mobile app has no cookies. It says so with the header "X-Client-Type: mobile" and then
// gets its tokens in the response body (and sends the refresh token in the request body).
const isMobileClient = (req: Request) => req.get('x-client-type') === 'mobile';

// Facts about the caller, saved with the login session.
const requestMeta = (req: Request): RequestMeta => ({ ip: req.ip, userAgent: req.get('user-agent') });

// Sends the result of a sign-in back to the caller.
//  Website: both tokens travel in httpOnly cookies. The body has only the person and the short
//           access token, so scripts in the page can never read the long-lived refresh token.
//  Mobile app: no cookies; both tokens are in the body.
function sendSession(req: Request, res: Response, status: number, result: AuthResult) {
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
        sendSession(req, res, 201, await authService.register(req.body, requestMeta(req)));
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