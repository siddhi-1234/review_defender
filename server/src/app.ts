

/* Builds the Express app with request logging (with a request id), Helmet security 
headers, CORS for the website, JSON parsing (1 MB limit), cookies, 
a rate limit (300 per minute), the routes, and the 404 and error 
handlers. */

import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRouter } from './routes/index.js';
import { logger } from './utils/logger.js';

export function createApp() {
    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', 1);

    app.use(
        pinoHttp({
            logger,
            genReqId: (req, res) => {
                const id = (req.headers['x-request-id'] as string) || randomUUID();
                res.setHeader('x-request-id', id);
                return id;
            },
        }),
    );
    app.use(helmet());
    app.use(cors({ origin: env.corsOrigins, credentials: true }));
    app.use(express.json({ limit: '1mb' }));
    app.use(cookieParser());
    app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));

    app.use('/api/v1', apiRouter);
    app.use(notFoundHandler);
    app.use(errorHandler);
    return app;
}