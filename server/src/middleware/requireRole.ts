/* You write requireRole('owner') on a route, and only owners get in. 
A signed-in person with another role gets a clear "no permission" 
error (403). If we ever forget to put authenticate first, it 
refuses to run instead of letting everyone in. */

import type { RequestHandler } from 'express';
import type { Role } from '@rd/shared';
import { AppError } from '../utils/AppError.js';
import { getAuth } from './authenticate.js';

// Allows a route only for some roles. It must come AFTER "authenticate".
// Example: router.delete('/locations/:id', authenticate, requireRole('owner'), handler)
export function requireRole(...allowed: Role[]): RequestHandler {
    return (req, _res, next) => {
        // Throws "please sign in" if authenticate did not run first.
        const { role } = getAuth(req);
        // Signed in, but this role is not allowed here -> 403 "no permission".
        if (!allowed.includes(role)) return next(AppError.forbidden());
        next();
    };
}