import { Router } from 'express';
import { authRouter } from './auth.js';
import { healthRouter } from './health.js';

/** All routes live under /api/v1. Add new routers here (locations, customers, ...). */
export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);