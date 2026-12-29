/* Logs incoming booking/job completion events from external software. 
Its unique index { orgId, externalEventId } guarantees idempotency so 
duplicate webhook retries do not double-process the same job. */

import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';

const serviceEventSchema = new Schema(
    {
        orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
        locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
        customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
        externalEventId: { type: String, required: true, trim: true, maxlength: 120 },
        serviceDate: { type: Date, required: true, default: () => new Date() },
        eligibleForRequest: { type: Boolean, required: true },
        skipReason: { type: String, trim: true },
        metadata: { type: Schema.Types.Mixed },
    },
    { timestamps: true },
);

// Idempotency guarantee per organization for external booking/POS events
serviceEventSchema.index({ orgId: 1, externalEventId: 1 }, { unique: true });

export type ServiceEventDoc = InferSchemaType<typeof serviceEventSchema>;
export const ServiceEventModel = model('ServiceEvent', serviceEventSchema);
