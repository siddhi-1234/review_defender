import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

// A "rate limiter" counts requests per internet address (IP) and blocks the ones that come too
// often. It slows down people who try thousands of passwords or spam the sign-up.
// When the limit is reached, the request goes to our normal error handler, so the answer has the
// same JSON shape as every other error (status 429).
export function createLimiter(options: { windowMs: number; limit: number; skipSuccessfulRequests?: boolean }) {
    return rateLimit({
        windowMs: options.windowMs, // the time window, in milliseconds
        limit: options.limit, // how many requests are allowed inside the window
        skipSuccessfulRequests: options.skipSuccessfulRequests ?? false, // do not count requests that succeeded
        standardHeaders: true, // tell the caller how many tries are left (RateLimit-* headers)
        legacyHeaders: false,
        handler: (_req, _res, next) => {
            next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Please wait a few minutes and try again.'));
        },
    });
}

// Automatic tests create many accounts and logins from the same address in a few seconds, so in
// tests the ready-made limiters below use a very high limit. The real limits apply everywhere else.
const inTests = env.NODE_ENV === 'test';

// Ready-made limiters for the sensitive routes (used from step 1.5 on):
// Login: 10 FAILED tries per 15 minutes per address. Successful logins are not counted.
export const loginLimiter = createLimiter({
    windowMs: 15 * 60 * 1000,
    limit: inTests ? 10_000 : 10,
    skipSuccessfulRequests: true,
});
// Sign-up: 5 new accounts per hour per address.
export const registerLimiter = createLimiter({ windowMs: 60 * 60 * 1000, limit: inTests ? 10_000 : 5 });
// Forgot-password, email-verification resend and similar: 5 per hour per address.
export const emailActionLimiter = createLimiter({ windowMs: 60 * 60 * 1000, limit: inTests ? 10_000 : 5 });
// Opening a link from an email (confirm email, reset password): 30 tries per 15 minutes per address.
// The tokens are impossible to guess, so this is only a safety net; it is higher than the others
// so a person who clicks a used link a few times is not blocked.
export const tokenLimiter = createLimiter({ windowMs: 15 * 60 * 1000, limit: inTests ? 10_000 : 30 });