/* Implements the five location actions (list, get one, create, update, 
delete) scoped to the signed-in user's business (orgId), checking 
that the user is active and restricting managers/staff to only their 
assigned locations. */

import type { HydratedDocument } from 'mongoose';
import type { CreateLocationInput, LocationDto, UpdateLocationInput } from '@rd/shared';
import type { AuthContext } from '../middleware/authenticate.js';
import { LocationModel, UserModel } from '../models/index.js';
import type { LocationDoc, UserDoc } from '../models/index.js';
import { AppError } from '../utils/AppError.js';

// Turns a saved location document into the safe shape the website and mobile app receive.
function toLocationDto(doc: HydratedDocument<LocationDoc>): LocationDto {
    return {
        id: String(doc._id),
        orgId: String(doc.orgId),
        name: doc.name,
        ...(doc.address ? { address: doc.address } : {}),
        timezone: doc.timezone,
        createdAt: doc.createdAt.toISOString(),
    };
}

// Loads the signed-in user from the database and makes sure they are still active
// in this business. We read their locationIds fresh on every request so role or
// location changes made by an owner take effect right away.
async function requireActiveUser(auth: AuthContext): Promise<HydratedDocument<UserDoc>> {
    const user = await UserModel.findOne({ _id: auth.userId, orgId: auth.orgId });
    if (!user || !user.isActive) {
        throw AppError.unauthorized();
    }
    return user;
}

// Lists locations visible to the signed-in person.
// Owners see every location of their business; managers and staff see only the ones assigned to them.
export async function listLocations(auth: AuthContext): Promise<LocationDto[]> {
    const user = await requireActiveUser(auth);

    const filter =
        user.role === 'owner'
            ? { orgId: auth.orgId }
            : { orgId: auth.orgId, _id: { $in: user.locationIds } };

    const docs = await LocationModel.find(filter).sort({ createdAt: 1 });
    return docs.map(toLocationDto);
}

// Returns one location by id, only if it belongs to the caller's business and
// (for managers/staff) is in their assigned locations.
export async function getLocation(auth: AuthContext, locationId: string): Promise<LocationDto> {
    const user = await requireActiveUser(auth);

    // Always filter by orgId from the signed token, so another business's location gives 404.
    const location = await LocationModel.findOne({ _id: locationId, orgId: auth.orgId });
    if (!location) {
        throw AppError.notFound('Location not found.');
    }

    // Managers and staff may only open locations assigned to them.
    if (user.role !== 'owner') {
        const allowed = user.locationIds.some((id) => String(id) === String(location._id));
        if (!allowed) {
            throw AppError.forbidden();
        }
    }

    return toLocationDto(location);
}

// Creates a new location inside the owner's business.
// Note: the route also checks requireRole('owner') at the door.
export async function createLocation(
    auth: AuthContext,
    input: CreateLocationInput,
): Promise<LocationDto> {
    await requireActiveUser(auth);

    const location = await LocationModel.create({
        orgId: auth.orgId, // always from the signed token, never from the request body
        name: input.name,
        ...(input.address ? { address: input.address } : {}),
        timezone: input.timezone,
    });

    return toLocationDto(location);
}

// Updates a location inside the owner's business.
export async function updateLocation(
    auth: AuthContext,
    locationId: string,
    input: UpdateLocationInput,
): Promise<LocationDto> {
    await requireActiveUser(auth);

    // Build $set and $unset cleanly so sending an empty address clears the saved address.
    const setFields: Record<string, unknown> = {};
    const unsetFields: Record<string, 1> = {};

    if (input.name !== undefined) setFields.name = input.name;
    if (input.timezone !== undefined) setFields.timezone = input.timezone;
    if (input.address !== undefined) {
        if (input.address === '') {
            unsetFields.address = 1;
        } else {
            setFields.address = input.address;
        }
    }

    const update: Record<string, unknown> = {};
    if (Object.keys(setFields).length > 0) update.$set = setFields;
    if (Object.keys(unsetFields).length > 0) update.$unset = unsetFields;

    const updated = await LocationModel.findOneAndUpdate(
        { _id: locationId, orgId: auth.orgId },
        update,
        { new: true, runValidators: true },
    );
    if (!updated) {
        throw AppError.notFound('Location not found.');
    }

    return toLocationDto(updated);
}

// Deletes a location inside the owner's business and removes it from any user's assigned list.
export async function deleteLocation(auth: AuthContext, locationId: string): Promise<void> {
    await requireActiveUser(auth);

    const deleted = await LocationModel.findOneAndDelete({ _id: locationId, orgId: auth.orgId });
    if (!deleted) {
        throw AppError.notFound('Location not found.');
    }

    // Tidy up assigned locationIds on users in this business so no stale ids remain.
    await UserModel.updateMany(
        { orgId: auth.orgId },
        { $pull: { locationIds: deleted._id } },
    );
}