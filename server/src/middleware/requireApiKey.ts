/* Authenticates external booking or POS software using an API key sent in the
   "x-api-key" header. Looks up the key's SHA-256 fingerprint in MongoDB and
   attaches orgId (and optional locationId) to req.apiKeyAuth. */

import type { Request, RequestHandler } from 'express';
import { ApiKeyModel } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { hashToken } from '../utils/tokens.js';

export interface ApiKeyContext {
    apiKeyId: string;
    orgId: string;
    locationId: string | null;
}

declare global {
    namespace Express {
        interface Request {
            apiKeyAuth?: ApiKeyContext;
        }
    }
}

function readApiKey(req: Request): string | undefined {
    const header = req.headers['x-api-key'];
    if (typeof header === 'string' && header.trim().length > 0) {
        return header.trim();
    }
    const auth = req.headers.authorization;
    if (auth?.startsWith('ApiKey ')) {
        return auth.slice('ApiKey '.length).trim() || undefined;
    }
    return undefined;
}

export const requireApiKey: RequestHandler = async (req, _res, next) => {
    try {
        const rawKey = readApiKey(req);
        if (!rawKey) {
            return next(new AppError(401, 'API_KEY_MISSING', 'Missing x-api-key header.'));
        }

        const keyHash = hashToken(rawKey);
        const keyDoc = await ApiKeyModel.findOne({ keyHash, revokedAt: null });
        if (!keyDoc) {
            return next(new AppError(401, 'API_KEY_INVALID', 'Invalid or revoked API key.'));
        }

        // Best-effort timestamp update without blocking the intake request
        ApiKeyModel.updateOne({ _id: keyDoc._id }, { $set: { lastUsedAt: new Date() } }).catch(() => { });

        req.apiKeyAuth = {
            apiKeyId: String(keyDoc._id),
            orgId: String(keyDoc.orgId),
            locationId: keyDoc.locationId ? String(keyDoc.locationId) : null,
        };
        next();
    } catch (err) {
        next(err);
    }
};

export function getApiKeyAuth(req: Request): ApiKeyContext {
    if (!req.apiKeyAuth) {
        throw new AppError(401, 'API_KEY_MISSING', 'API key authentication required.');
    }
    return req.apiKeyAuth;
}
