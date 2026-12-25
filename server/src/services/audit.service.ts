/* It is one shared helper that saves a single entry of the audit log: 
which business, who did it, what happened, and to what. If saving 
fails, it only writes a note in the server log, so a logging problem 
can never break the action itself. */

import { AuditLogModel } from '../models/index.js';
import { logger } from '../utils/logger.js';

// Information recorded about one important action. Do not include passwords or tokens.
export interface AuditEvent {
    orgId: string;
    actorId?: string;
    action: string;
    entity?: string;
    entityId?: string;
    ip?: string;
}

// Audit logging should not make an otherwise successful user action fail.
// If saving an entry fails, record the error explicitly for operators.
export async function recordAuditEvent(event: AuditEvent): Promise<void> {
    try {
        await AuditLogModel.create(event);
    } catch (err) {
        logger.error(
            { err, action: event.action, orgId: event.orgId },
            'Failed to save audit log entry',
        );
    }
}