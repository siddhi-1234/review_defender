/* Maintains the per-location opt-out suppression list ({ orgId, 
locationId, phoneE164 }). Even if a customer is deleted or re-uploaded
later in a CSV, this record ensures they stay opted out at that branch 
unless explicitly opted back in. */

import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';

const optOutSchema = new Schema(
    {
        orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
        locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
        phoneE164: { type: String, required: true, trim: true },
        reason: { type: String, trim: true, maxlength: 250 },
        source: {
            type: String,
            enum: ['manual', 'sms_stop', 'api'],
            required: true,
            default: 'manual',
        },
        optedOutAt: { type: Date, required: true, default: () => new Date() },
    },
    { timestamps: true },
);

optOutSchema.index({ orgId: 1, locationId: 1, phoneE164: 1 }, { unique: true });

export type OptOutDoc = InferSchemaType<typeof optOutSchema>;
export const OptOutModel = model('OptOut', optOutSchema);
