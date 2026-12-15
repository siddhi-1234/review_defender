/* It describes an organisation (one business): a name of 2 to 120 
characters, and a status that is active by default and can be 
suspended. MongoDB fills in the created and updated dates by itself.
Why we need it: Every customer, review and message in our system 
will belong to one organisation. That separation is how we keep 
one business's data from ever showing up in another's. */


import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';


const organizationSchema = new Schema(
    {
        name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
        // 'active' normally. An admin can 'suspend' a business later (for example after payment problems).
        status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    },
    // timestamps: true makes MongoDB fill in createdAt and updatedAt for us.
    { timestamps: true },
);

// The TypeScript type of a saved organisation, worked out from the schema above.
export type OrganizationDoc = InferSchemaType<typeof organizationSchema>;

// The tool we use to create, find and change organisations in the database.
export const OrganizationModel = model('Organization', organizationSchema);