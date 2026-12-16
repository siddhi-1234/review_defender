import type { Request } from 'express';
import { getAuth } from './authenticate.js';

// "Tenant" = one business. These two helpers make sure every database query and every new
// document belongs to the business of the SIGNED-IN person, taken from the token.
// The business id is never read from the request body or the address, so nobody can ask for
// another business's data by changing a number in a request.

// Use in every find / update / delete on a tenant-owned collection.
// Example: LocationModel.find(tenantFilter(req))
// The orgId is written LAST, so even if "extra" contains an orgId it is overwritten.
export function tenantFilter(req: Request, extra: Record<string, unknown> = {}) {
    return { ...extra, orgId: getAuth(req).orgId };
}

// Use when creating a document: adds the signed-in person's orgId and replaces any orgId that
// came in the data.
// Example: LocationModel.create(tenantData(req, { name: 'Main shop', timezone: 'Asia/Kolkata' }))
export function tenantData<T extends object>(req: Request, data: T) {
    return { ...data, orgId: getAuth(req).orgId };
}