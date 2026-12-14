import type { RequestHandler } from 'express';
import type { ZodSchema } from 'zod';

/** Validate and replace req.body / req.query / req.params with parsed, typed data. */
export const validate =
    (schemas: { body?: ZodSchema; query?: ZodSchema; params?: ZodSchema }): RequestHandler =>
        (req, _res, next) => {
            try {
                if (schemas.body) req.body = schemas.body.parse(req.body);
                if (schemas.query) req.query = schemas.query.parse(req.query) as typeof req.query;
                if (schemas.params) req.params = schemas.params.parse(req.params) as typeof req.params;
                next();
            } catch (e) {
                next(e);
            }
        };