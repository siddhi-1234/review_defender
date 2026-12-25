/* One test that checks an audit entry is saved with its business, 
action and related entity. */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { AuditLogModel, OrganizationModel } from '../src/models/index.js';
import { recordAuditEvent } from '../src/services/audit.service.js';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb.js';

beforeAll(connectTestDb);
beforeEach(clearTestDb);
afterAll(disconnectTestDb);

describe('audit service', () => {
    it('saves an action with its business and related entity', async () => {
        const org = await OrganizationModel.create({ name: 'Glow Salon' });
        const entityId = new Types.ObjectId().toString();

        await recordAuditEvent({
            orgId: String(org._id),
            action: 'location.created',
            entity: 'location',
            entityId,
            ip: '192.0.2.1',
        });

        const entry = await AuditLogModel.findOne({ orgId: org._id, action: 'location.created' });
        expect(entry).toMatchObject({
            orgId: org._id,
            action: 'location.created',
            entity: 'location',
            entityId: new Types.ObjectId(entityId),
            ip: '192.0.2.1',
        });
    });
});