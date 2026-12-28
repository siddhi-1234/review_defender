import { z } from 'zod';

// What the website SENDS
// The options of the audit-log list, taken from the address, for example:
// /api/v1/audit-logs?page=2&pageSize=20&action=location.created
// Text from an address is always text, so z.coerce turns "2" into the number 2.
export const auditLogQuerySchema = z.object({
    // Which page to show. The first page is 1.
    page: z.coerce.number().int().min(1).default(1),
    // How many entries per page: 20 unless asked otherwise, never more than 100.
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    // Optional: only show one kind of action, for example "invite.revoked".
    action: z.string().trim().min(1).max(100).optional(),
});

export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

// What the server SENDS back
// One line of the audit log as the website may see it.
export interface AuditLogDto {
    id: string;
    action: string; // what happened, e.g. "location.created"
    entity?: string; // what it happened to, e.g. "location"
    entityId?: string;
    actorId?: string; // who did it (empty when the system did it)
    actorName?: string; // that person's name, when they still exist in this business
    details?: Record<string, unknown>;
    ip?: string;
    createdAt: string; // date and time as text
}
