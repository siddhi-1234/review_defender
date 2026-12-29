import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';
import { CONSENT_SOURCES, CONSENT_STATUSES } from '@rd/shared';

const customerSchema = new Schema(
    {
        orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
        locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
        name: { type: String, required: true, trim: true, maxlength: 120 },
        phoneE164: { type: String, required: true, trim: true },
        email: { type: String, trim: true, lowercase: true, maxlength: 200 },
        consentStatus: {
            type: String,
            enum: CONSENT_STATUSES,
            required: true,
            default: 'opted_in',
        },
        consentSource: {
            type: String,
            enum: CONSENT_SOURCES,
            required: true,
            default: 'manual',
        },
        consentUpdatedAt: { type: Date, required: true, default: () => new Date() },
        lastRequestSentAt: { type: Date, default: null },
        notes: { type: String, trim: true, maxlength: 500 },
    },
    { timestamps: true },
);

// Atomic duplicate prevention per organization + location + E.164 phone
customerSchema.index({ orgId: 1, locationId: 1, phoneE164: 1 }, { unique: true });

export type CustomerDoc = InferSchemaType<typeof customerSchema>;
export const CustomerModel = model('Customer', customerSchema);
