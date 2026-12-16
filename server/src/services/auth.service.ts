import type { CookieOptions, Request, Response } from 'express';
import { ACCESS_COOKIE_NAME } from '../middleware/authenticate.js';
import { env } from '../config/env.js';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS } from './tokens.js';

// Cookies are how the WEBSITE stays signed in. Both are "httpOnly": JavaScript running in the
// browser cannot read them, so a bug or a malicious script on the page cannot steal them.
export const REFRESH_COOKIE_NAME = 'rd_refresh';

// The refresh cookie is only sent to the sign-in routes, never to the rest of the API.
const REFRESH_COOKIE_PATH = '/api/v1/auth';

// Settings shared by both cookies.
//  httpOnly : hidden from scripts in the browser
//  sameSite : "lax" = the browser does not send the cookie on requests started by other websites
//  secure   : only over HTTPS; switched on in production (localhost uses plain http)
function baseOptions(): CookieOptions {
    return { httpOnly: true, sameSite: 'lax', secure: env.isProd };
}

// The mobile app has no cookies. It says so with the header "X-Client-Type: mobile" and then
// receives and sends its tokens in the request/response body instead.
export function isMobileClient(req: Request): boolean {
    return req.get('x-client-type') === 'mobile';
}

// Puts both tokens into cookies on the response.
export function setAuthCookies(res: Response, tokens: { accessToken: string; refreshToken: string }): void {
    res.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
        ...baseOptions(),
        path: '/',
        maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
    });
    res.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
        ...baseOptions(),
        path: REFRESH_COOKIE_PATH,
        maxAge: REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
}

// Removes both cookies (the browser forgets them). The options must match the ones used when
// the cookies were created, otherwise the browser keeps them.
export function clearAuthCookies(res: Response): void {
    res.clearCookie(ACCESS_COOKIE_NAME, { ...baseOptions(), path: '/' });
    res.clearCookie(REFRESH_COOKIE_NAME, { ...baseOptions(), path: REFRESH_COOKIE_PATH });
}

// Finds the refresh token in a request: first the cookie (website), then the body (mobile app).
export function readRefreshToken(req: Request): string | undefined {
    const fromCookie = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof fromCookie === 'string' && fromCookie.length > 0) return fromCookie;
    const fromBody = req.body?.refreshToken;
    return typeof fromBody === 'string' && fromBody.length > 0 ? fromBody : undefined;
}