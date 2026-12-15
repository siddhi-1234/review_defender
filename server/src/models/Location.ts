/* It describes a location: which business owns it (orgId), its name, 
an optional address and its time zone. */

import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';

// A location is one shop, clinic or branch of a business. Customers, review requests and
// reviews will all belong to a location.
const locationSchema = new Schema(
    {
        // Which business this location belongs to. Every query must filter by it (tenant isolation).
        // index: true makes looking up "all locations of this business" fast.
        orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
        name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
        address: { type: String, trim: true, maxlength: 300 },
        // Time zone name such as "Asia/Kolkata"; the shared rules check it is a real one.
        timezone: { type: String, required: true, trim: true },
    },
    { timestamps: true },
);

export type LocationDoc = InferSchemaType<typeof locationSchema>;
export const LocationModel = model('Location', locationSchema);