/* It describes one signed-in device: whose it is, a hash of the 
resh token, when it expires, and when it was cancelled, if ever. 
MongoDB deletes expired sessions by itself */

import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';

// A session is one signed-in device. It stores the refresh token (the long-lived key that gets
// a new short-lived access token). One person can have several sessions: phone, laptop, ...
const sessionSchema = new Schema(
    {
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
        // A hash of the refresh token. The token itself is never saved, so a stolen database cannot be used to sign in.
        tokenHash: { type: String, required: true, unique: true },
        // When this session stops working.
        expiresAt: { type: Date, required: true },
        // Set when the person logs out, or when we spot a token being reused (a sign of theft).
        revokedAt: { type: Date },
        // Handy for a "your devices" list and for investigating problems.
        userAgent: { type: String, maxlength: 300 },
        ip: { type: String, maxlength: 64 },
    },
    { timestamps: true },
);

// MongoDB deletes each session by itself once expiresAt has passed (expireAfterSeconds: 0),
// so the collection never fills up with dead sessions.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type SessionDoc = InferSchemaType<typeof sessionSchema>;
export const SessionModel = model('Session', sessionSchema);