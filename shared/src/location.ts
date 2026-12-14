/* It defines what a location looks like when you create or edit one:
 a name, an optional address, and a valid time zone. 
 It also defines the shape the server sends back.
Why we need it: A business can have several shops, and every 
customer, review and SMS belongs to one location. 
The time zone matters because the SMS quiet hours (no texts at night)
 are calculated in the location's own time. */


import { z } from 'zod';

// A time zone name such as "Asia/Kolkata" or "America/New_York".
// We ask the browser/Node itself whether it knows the name: an unknown name makes it throw an error.
export const timezoneSchema = z
    .string()
    .trim()
    .min(1, 'Please choose a time zone.')
    .refine((tz) => {
        try {
            new Intl.DateTimeFormat('en-US', { timeZone: tz });
            return true;
        } catch {
            return false;
        }
    }, 'That time zone is not valid.');

// Create a location (one shop, clinic or branch of the business).
export const createLocationSchema = z.object({
    name: z.string().trim().min(2, 'Please enter the location name.').max(120),
    // The address is optional for now; it is only shown to the team.
    address: z.string().trim().max(300).optional(),
    timezone: timezoneSchema,
});
export type CreateLocationInput = z.infer<typeof createLocationSchema>;

// Edit a location: every field is optional, but at least one must be sent.
export const updateLocationSchema = createLocationSchema
    .partial()
    .refine((v) => Object.keys(v).length > 0, 'Send at least one field to change.');
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;

// A location as the server sends it back.
export interface LocationDto {
    id: string;
    orgId: string;
    name: string;
    address?: string;
    timezone: string;
    createdAt: string; // date and time as text, e.g. "2026-12-14T10:30:00.000Z"
}