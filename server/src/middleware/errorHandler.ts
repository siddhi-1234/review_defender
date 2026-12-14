import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorBody } from '@rd/shared';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
    next(AppError.notFound(`No route for ${req.method} ${req.path}`));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
    let status = 500;
    let body: ApiErrorBody['error'] = {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong on our side. Please try again.',
    };

    if (err instanceof AppError) {
        status = err.status;
        body = { code: err.code, message: err.message, details: err.details };
    } else if (err instanceof ZodError) {
        status = 400;
        body = {
            code: 'VALIDATION_ERROR',
            message: 'Some fields are invalid.',
            details: err.flatten().fieldErrors,
        };
    } else if (err?.type === 'entity.parse.failed') {
        status = 400;
        body = { code: 'BAD_JSON', message: 'The request body is not valid JSON.' };
    }

    if (status >= 500) logger.error({ err, path: req.path }, 'Unhandled error');
    const requestId = (req as unknown as { id?: string }).id;
    res.status(status).json({ error: { ...body, requestId } } satisfies ApiErrorBody);
};