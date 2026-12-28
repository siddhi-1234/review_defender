import { Router } from 'express';
import { auditLogQuerySchema } from '@rd/shared';
import { authenticate, getAuth } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { listAuditLogs } from '../services/audit.service.js';

export const auditRouter = Router();

auditRouter.use(authenticate, requireRole('owner'));

// GET /api/v1/audit-logs?page=1&pageSize=20&action=...
auditRouter.get('/', async (req, res, next) => {
    try {
        const query = auditLogQuerySchema.parse(req.query);
        const result = await listAuditLogs(getAuth(req), query);
        res.json({ data: result });
    } catch (err) {
        next(err);
    }
});
