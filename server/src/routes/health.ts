//use it to check that the API and database are alive.

import { Router } from 'express';
import type { HealthResponse } from '@rd/shared';
import { isDbConnected } from '../db/connect.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
    const db = isDbConnected();
    const body: HealthResponse = {
        status: db ? 'ok' : 'degraded',
        service: 'review-defender-api',
        version: '0.1.0',
        uptimeSeconds: Math.round(process.uptime()),
        database: db ? 'connected' : 'disconnected',
        time: new Date().toISOString(),
    };
    res.status(db ? 200 : 503).json(body);
});