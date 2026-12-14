import { Router } from 'express';
import { healthRouter } from './health.js';

/** All routes live under /api/v1. Add new routers here (auth, locations, customers, ...). */
export const apiRouter = Router();

apiRouter.use('/health', healthRouter);