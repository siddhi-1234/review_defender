/* It describes a person who can sign in: their business (orgId), 
name, email, role, which locations they work at, and whether 
they're active. The email is trimmed and lowercased, and no two 
accounts can share one email. The password hash and the four
 reset-token fields are hidden from normal database queries. */


import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';
import { ROLES } from '@rd/shared';

// A user is a person who can sign in: the business owner, a manager or a staff member.
const userSchema = new Schema(
    {
        // The business this person belongs to (every query must filter by it).
        orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
        name: { type: String, required: true, trim: true, maxlength: 80 },
        // The login email. lowercase + trim make "  Siddhi@Mail.com " and "siddhi@mail.com" the same account.
        // unique: true means one email can only have one account in the whole system.
        email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
        // We never store the real password, only a "hash" (a one-way scramble; see step 1.3).
        // select: false means normal queries do NOT return it, so it cannot leak by accident.
        passwordHash: { type: String, required: true, select: false },
        // owner, manager or staff (the list comes from the shared package, so it is written only once).
        role: { type: String, enum: [...ROLES], required: true },
        // The locations this person works with. Owners see all locations, so for them this can stay empty.
        locationIds: { type: [Schema.Types.ObjectId], ref: 'Location', default: [] },
        emailVerified: { type: Boolean, default: false },
        // false = the owner switched this person off; they can no longer sign in.
        isActive: { type: Boolean, default: true },
        lastLoginAt: { type: Date },

        // Used in step 1.6 (confirm email / forgot password). We store only a hash of each token,
        // never the token itself, and select: false keeps them out of normal query results.
        emailVerifyTokenHash: { type: String, select: false },
        emailVerifyExpiresAt: { type: Date, select: false },
        resetTokenHash: { type: String, select: false },
        resetExpiresAt: { type: Date, select: false },
    },
    { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema>;
export const UserModel = model('User', userSchema);