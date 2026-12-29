/* Stores hashed API keys (keyHash + visible keyPrefix) created by 
business owners so external booking or POS software can authenticate 
against the service-event intake endpoint without user login tokens. */

import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';

const apiKeySchema = new Schema(
    {
        orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
        locationId: { type: Schema.Types.ObjectId, ref: 'Location', default: null },
        name: { type: String, required: true, trim: true, maxlength: 80 },
        keyPrefix: { type: String, required: true, trim: true },
        keyHash: { type: String, required: true, unique: true },
        createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        lastUsedAt: { type: Date, default: null },
        revokedAt: { type: Date, default: null },
    },
    { timestamps: true },
);

export type ApiKeyDoc = InferSchemaType<typeof apiKeySchema>;
export const ApiKeyModel = model('ApiKey', apiKeySchema);
