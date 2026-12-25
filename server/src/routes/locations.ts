/* It adds five web addresses under /api/v1/locations: list, open one, 
create, change and delete. Every one needs a signed-in person. 
Create, change and delete are for owners only, and anyone else 
gets a "403 no permission". Before any database work, the id in the 
address and the data in the request are checked with the shared rules. */


import { Router } from 'express';
import { createLocationSchema, idParamSchema, updateLocationSchema } from '@rd/shared';
import { authenticate, getAuth } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { recordAuditEvent } from '../services/audit.service.js';
import * as locationService from '../services/location.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// The location routes. They only pass data in and out; the real work is in location.service.ts.
export const locationsRouter = Router();

// Everything below needs a signed-in person. Placing it here, once, means no location route
// can ever be reached without signing in, even if someone forgets to add it to a new route later.
locationsRouter.use(authenticate);

// GET /api/v1/locations : the locations this person may see.
// Owners get all locations of their business; managers and staff get only the ones assigned to them.
locationsRouter.get(
    '/',
    asyncHandler(async (req, res) => {
        res.json({ locations: await locationService.listLocations(getAuth(req)) });
    }),
);

// GET /api/v1/locations/:id : one location.
// validate() checks that :id looks like a real id before any database work happens.
locationsRouter.get(
    '/:id',
    validate({ params: idParamSchema }),
    asyncHandler(async (req, res) => {
        res.json({ location: await locationService.getLocation(getAuth(req), req.params.id) });
    }),
);

// POST /api/v1/locations : add a location. Owners only.
// requireRole('owner') stops managers and staff here with a 403 "no permission".
locationsRouter.post(
    '/',
    requireRole('owner'),
    validate({ body: createLocationSchema }),
    asyncHandler(async (req, res) => {
        const auth = getAuth(req);
        const location = await locationService.createLocation(auth, req.body);
        // Write the action into the audit log (who, what, when, from where).
        await recordAuditEvent({ orgId: auth.orgId, actorId: auth.userId, action: 'location.created', entity: 'location', entityId: location.id, ip: req.ip });
        res.status(201).json({ location });
    }),
);

// PATCH /api/v1/locations/:id : change the name, address or time zone. Owners only.
// Sending address: "" removes the saved address.
locationsRouter.patch(
    '/:id',
    requireRole('owner'),
    validate({ params: idParamSchema, body: updateLocationSchema }),
    asyncHandler(async (req, res) => {
        const auth = getAuth(req);
        const location = await locationService.updateLocation(auth, req.params.id, req.body);
        await recordAuditEvent({ orgId: auth.orgId, actorId: auth.userId, action: 'location.updated', entity: 'location', entityId: location.id, ip: req.ip });
        res.json({ location });
    }),
);

// DELETE /api/v1/locations/:id : remove a location. Owners only. Answers 204 (success, nothing to show).
locationsRouter.delete(
    '/:id',
    requireRole('owner'),
    validate({ params: idParamSchema }),
    asyncHandler(async (req, res) => {
        const auth = getAuth(req);
        await locationService.deleteLocation(auth, req.params.id);
        await recordAuditEvent({ orgId: auth.orgId, actorId: auth.userId, action: 'location.deleted', entity: 'location', entityId: req.params.id, ip: req.ip });
        res.status(204).end();
    }),
);