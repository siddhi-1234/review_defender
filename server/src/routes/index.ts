import { Router } from 'express';
import { authRouter } from './auth.js';
import { healthRouter } from './health.js';
import { invitesRouter } from './invites.js';
import { locationsRouter } from './locations.js';
import { auditRouter } from './audit.routes.js';


/** All routes live under /api/v1. Add new routers here (customers, ...). */
export const apiRouter = Router();
apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/locations', locationsRouter);
apiRouter.use('/invites', invitesRouter);
apiRouter.use('/audit-logs', auditRouter);
