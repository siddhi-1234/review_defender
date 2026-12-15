import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';

// The audit log is a diary of important actions: who did what, and when.
// Examples: "user.login", "location.created", "invite.sent". It is only ever added to, never edited.
const auditLogSchema = new Schema(
    {
        // The business the action happened in (every query must filter by it).
        orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
        // Who did it. Empty when the system did it by itself (for example a scheduled job).
        actorId: { type: Schema.Types.ObjectId, ref: 'User' },
        // What happened, as a short code such as "location.created".
        action: { type: String, required: true, trim: true, maxlength: 100 },
        // What it happened to, e.g. entity "location" with its id.
        entity: { type: String, trim: true, maxlength: 50 },
        entityId: { type: Schema.Types.ObjectId },
        // A little extra information. Never put passwords, tokens or full phone numbers here.
        details: { type: Schema.Types.Mixed },
        ip: { type: String, maxlength: 64 },
    },
    // Only createdAt: an entry is never changed after it is written, so there is no updatedAt.
    { timestamps: { createdAt: true, updatedAt: false } },
);

// Shows the newest entries of one business quickly.
auditLogSchema.index({ orgId: 1, createdAt: -1 });

export type AuditLogDoc = InferSchemaType<typeof auditLogSchema>;
export const AuditLogModel = model('AuditLog', auditLogSchema);