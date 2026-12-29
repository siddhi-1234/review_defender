/* Creates, lists, and revokes API keys used by external booking software.
   Raw secrets are shown once at creation; only SHA-256 hashes are persisted. */

import type { CreateApiKeyInput } from '@rd/shared';
import type { AuthContext } from '../middleware/authenticate.js';
import { ApiKeyModel, LocationModel } from '../models/index.js';
import { recordAuditEvent } from './audit.service.js';
import { AppError } from '../utils/AppError.js';
import { createOpaqueToken, hashToken } from '../utils/tokens.js';

export async function createApiKey(auth: AuthContext, input: CreateApiKeyInput) {
    if (input.locationId) {
        const loc = await LocationModel.findOne({ _id: input.locationId, orgId: auth.orgId }).lean();
        if (!loc) {
            throw new AppError(404, 'LOCATION_NOT_FOUND', 'Location not found in this organization.');
        }
    }

    const { token } = createOpaqueToken();
    const rawKey = `rd_live_${token}`;
    const keyPrefix = rawKey.slice(0, 14);
    const keyHash = hashToken(rawKey);

    const doc = await ApiKeyModel.create({
        orgId: auth.orgId,
        locationId: input.locationId || null,
        name: input.name,
        keyPrefix,
        keyHash,
        createdBy: auth.userId,
    });

    await recordAuditEvent({
        orgId: auth.orgId,
        actorId: auth.userId,
        action: 'api_key.created',
        entity: 'ApiKey',
        entityId: String(doc._id),
    });

    return {
        id: String(doc._id),
        name: doc.name,
        keyPrefix: doc.keyPrefix,
        locationId: doc.locationId ? String(doc.locationId) : null,
        rawKey, // Returned once upon creation
        createdAt: doc.createdAt.toISOString(),
    };
}

export async function listApiKeys(auth: AuthContext) {
    const keys = await ApiKeyModel.find({ orgId: auth.orgId, revokedAt: null })
        .sort({ createdAt: -1 })
        .lean();

    return keys.map((k) => ({
        id: String(k._id),
        name: k.name,
        keyPrefix: k.keyPrefix,
        locationId: k.locationId ? String(k.locationId) : null,
        lastUsedAt: k.lastUsedAt ? k.lastUsedAt.toISOString() : null,
        createdAt: k.createdAt.toISOString(),
    }));
}

export async function revokeApiKey(auth: AuthContext, keyId: string) {
    const key = await ApiKeyModel.findOne({ _id: keyId, orgId: auth.orgId, revokedAt: null });
    if (!key) {
        throw new AppError(404, 'API_KEY_NOT_FOUND', 'API key not found.');
    }

    key.revokedAt = new Date();
    await key.save();

    await recordAuditEvent({
        orgId: auth.orgId,
        actorId: auth.userId,
        action: 'api_key.revoked',
        entity: 'ApiKey',
        entityId: String(key._id),
    });

    return { id: String(key._id), revoked: true };
}
