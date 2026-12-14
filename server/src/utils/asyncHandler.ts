import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Lets controllers be async without try/catch; errors go to the error handler. */
export const asyncHandler =
    (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
        (req, res, next) => {
            fn(req, res, next).catch(next);
        };