/* It is one shared helper that saves a single entry of the audit log: 
which business, who did it, what happened, and to what. If saving 
fails, it only writes a note in the server log, so a logging problem 
can never break the action itself. */

import type { AuditLogDto, AuditLogQuery, Paginated } from '@rd/shared';
import type { AuthContext } from '../middleware/authenticate.js';
import { AuditLogModel, UserModel } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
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

// Returns one page of the business's audit log, newest first. Owners only.
export async function listAuditLogs(
    auth: AuthContext,
    query: AuditLogQuery,
): Promise<Paginated<AuditLogDto>> {
    if (auth.role !== 'owner') {
        throw AppError.forbidden();
    }

    // The business ALWAYS comes from the signed token, so one business can never read another's log.
    // The optional "action" filter narrows the list, for example to "location.created".
    const filter = { orgId: auth.orgId, ...(query.action ? { action: query.action } : {}) };

    // Count everything that matches, and fetch just the requested page.
    // The second sort key (_id) keeps the order stable when two entries share the same second.
    const [total, entries] = await Promise.all([
        AuditLogModel.countDocuments(filter),
        AuditLogModel.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((query.page - 1) * query.pageSize)
            .limit(query.pageSize)
            .lean(),
    ]);

    // Look up the names of the people who did the actions (one query for the whole page).
    // Only users of this same business are looked up. A person who no longer exists shows no name.
    const actorIds = [...new Set(entries.flatMap((e) => (e.actorId ? [String(e.actorId)] : [])))];
    const actors = actorIds.length
        ? await UserModel.find({ _id: { $in: actorIds }, orgId: auth.orgId }).select('name').lean()
        : [];
    const nameById = new Map(actors.map((a) => [String(a._id), a.name]));

    const items: AuditLogDto[] = entries.map((e) => ({
        id: String(e._id),
        action: e.action,
        ...(e.entity ? { entity: e.entity } : {}),
        ...(e.entityId ? { entityId: String(e.entityId) } : {}),
        ...(e.actorId ? { actorId: String(e.actorId) } : {}),
        ...(e.actorId && nameById.has(String(e.actorId))
            ? { actorName: nameById.get(String(e.actorId)) }
            : {}),
        ...(e.details ? { details: e.details as Record<string, unknown> } : {}),
        ...(e.ip ? { ip: e.ip } : {}),
        createdAt: (e as unknown as { createdAt: Date }).createdAt.toISOString(),
    }));

    return { items, page: query.page, pageSize: query.pageSize, total };
}
