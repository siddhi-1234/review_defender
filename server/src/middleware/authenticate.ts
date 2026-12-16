/* It finds the login token in the request, either in a Bearer header 
(for the future mobile app) or in the secure cookie (for the website).
It checks the token, and a good token puts who is calling 
(user, business, role) into req.auth.
A missing or bad token stops the request with a clear 
"please sign in" error. */


import type { Request, RequestHandler } from 'express';
import type { Role } from '@rd/shared';
import { AppError } from '../utils/AppError.js';
import { verifyAccessToken } from '../utils/tokens.js';

// The name of the cookie where the website keeps the access token.
// (The cookie itself is created at login in step 1.5; it will be httpOnly, so scripts in the
// browser cannot read it.)
export const ACCESS_COOKIE_NAME = 'rd_access';

// Who is making the request. It is filled in by "authenticate" below and comes ONLY from the
// signed token, never from anything the caller typed in the request body or the address.
export interface AuthContext {
    userId: string;
    orgId: string;
    role: Role;
}

// Tell TypeScript that Express requests can carry our "auth" information.
declare global {
    namespace Express {
        interface Request {
            auth?: AuthContext;
        }
    }
}

// Finds the access token in the request. Two places are accepted:
//  1. The header "Authorization: Bearer <token>"  (used by the future mobile app and tools)
//  2. The httpOnly cookie                          (used by the website)
function readToken(req: Request): string | undefined {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
        return header.slice('Bearer '.length).trim() || undefined;
    }
    const cookie = req.cookies?.[ACCESS_COOKIE_NAME];
    return typeof cookie === 'string' && cookie.length > 0 ? cookie : undefined;
}

// Put this in front of every route that needs a signed-in person.
// No token or a bad token -> the request stops here with a 401 "please sign in" error.
// A good token -> req.auth is filled in and the request continues.
export const authenticate: RequestHandler = (req, _res, next) => {
    const token = readToken(req);
    if (!token) return next(AppError.unauthorized());
    try {
        req.auth = verifyAccessToken(token);
    } catch (err) {
        return next(err);
    }
    next();
};

// Use this inside a route to read who is making the request.
// If "authenticate" was forgotten on the route, this stops the request instead of letting it
// run without knowing who the person is.
export function getAuth(req: Request): AuthContext {
    if (!req.auth) throw AppError.unauthorized();
    return req.auth;
}