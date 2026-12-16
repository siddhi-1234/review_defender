/* It lets the website stay signed in without any JavaScript ever 
touching the tokens, which blocks a common way accounts get stolen. */

import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.js';
import { ACCESS_COOKIE_NAME } from '../middleware/authenticate.js';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS } from './tokens.js';

// The name of the cookie that holds the long-lived refresh token (the website's way of staying signed in).
export const REFRESH_COOKIE_NAME = 'rd_refresh';

// The refresh cookie is only sent to our sign-in routes, never to the rest of the API.
// That keeps the long-lived key away from requests that do not need it.
const REFRESH_COOKIE_PATH = '/api/v1/auth';

// Settings every login cookie shares:
//  httpOnly : scripts running in the browser cannot read it, so a stolen script cannot steal it
//  sameSite : 'lax' means the browser does not send it along with requests started by other websites
//  secure   : only sent over https. We turn it on in production; on your own computer (http) it must stay off
function baseOptions(): CookieOptions {
    return { httpOnly: true, sameSite: 'lax', secure: env.isProd };
}

// Puts the two login cookies on the reply, right after sign-up, login or refresh.
export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
    res.cookie(ACCESS_COOKIE_NAME, accessToken, {
        ...baseOptions(),
        path: '/',
        maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000, // milliseconds
    });
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
        ...baseOptions(),
        path: REFRESH_COOKIE_PATH,
        maxAge: REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
}

// Removes both cookies (logout). The path must be the same one the cookie was created with.
export function clearAuthCookies(res: Response): void {
    res.clearCookie(ACCESS_COOKIE_NAME, { ...baseOptions(), path: '/' });
    res.clearCookie(REFRESH_COOKIE_NAME, { ...baseOptions(), path: REFRESH_COOKIE_PATH });
}

// Finds the refresh token in a request. Two places are accepted:
//  1. the httpOnly cookie (the website)
//  2. the request body "refreshToken" (the future mobile app, which has no cookies)
export function readRefreshToken(req: Request): string | undefined {
    const fromCookie = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof fromCookie === 'string' && fromCookie.length > 0) return fromCookie;
    const fromBody = req.body?.refreshToken;
    return typeof fromBody === 'string' && fromBody.length > 0 ? fromBody : undefined;
}