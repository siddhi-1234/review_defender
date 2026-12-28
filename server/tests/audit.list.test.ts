/* Adds 17 tests verifying query schema validation, newest-first sorting,
 pagination, action filtering, tenant isolation, actor name lookups, 
 role checks, and tie-breaker ordering. */

import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLogQuerySchema } from '@rd/shared';
import type { AuthContext } from '../src/middleware/authenticate.js';
import { AuditLogModel, OrganizationModel, UserModel } from '../src/models/index.js';
import { listAuditLogs, recordAuditEvent } from '../src/services/audit.service.js';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb.js';

beforeAll(connectTestDb);
beforeEach(clearTestDb);
afterAll(disconnectTestDb);

// Helpers
// A business with an owner, returned together with the owner's "auth" (what the token would say).
async function makeBusiness(name: string) {
    const org = await OrganizationModel.create({ name });
    const owner = await UserModel.create({
        orgId: org._id,
        name: `Owner of ${name}`,
        email: `owner@${name.toLowerCase().replace(/\s+/g, '')}.test`,
        passwordHash: 'x'.repeat(30),
        role: 'owner',
    });
    const auth: AuthContext = { userId: String(owner._id), orgId: String(org._id), role: 'owner' };
    return { org, owner, auth };
}

// Writes several audit entries one after another, so they have different "created" times.
async function writeEntries(orgId: string, actorId: string | undefined, actions: string[]) {
    for (const action of actions) {
        await recordAuditEvent({
            orgId,
            actorId,
            action,
            entity: 'location',
            entityId: String(new Types.ObjectId()),
        });
    }
}

const firstPage = auditLogQuerySchema.parse({});

// The query rules (shared)
describe('auditLogQuerySchema', () => {
    it('uses page 1 and 20 per page when nothing is given', () => {
        expect(auditLogQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    });

    it('turns text from the address bar into numbers', () => {
        expect(auditLogQuerySchema.parse({ page: '2', pageSize: '50', action: 'location.created' })).toEqual({
            page: 2,
            pageSize: 50,
            action: 'location.created',
        });
    });

    it.each([{ page: '0' }, { page: '-1' }, { pageSize: '0' }, { pageSize: '101' }, { page: 'abc' }])(
        'rejects %o',
        (query) => {
            expect(auditLogQuerySchema.safeParse(query).success).toBe(false);
        },
    );
});

// Listing
describe('listAuditLogs', () => {
    it('returns the newest entry first, with the total', async () => {
        const b = await makeBusiness('Glow Salon');
        await writeEntries(b.auth.orgId, b.auth.userId, ['first', 'second', 'third']);
        const result = await listAuditLogs(b.auth, firstPage);
        expect(result.items.map((i) => i.action)).toEqual(['third', 'second', 'first']);
        expect(result).toMatchObject({ total: 3, page: 1, pageSize: 20 });
    });

    it('splits long lists into pages, with nothing left over past the end', async () => {
        const b = await makeBusiness('Glow Salon');
        await writeEntries(b.auth.orgId, b.auth.userId, ['a', 'b', 'c', 'd', 'e']);
        const page1 = await listAuditLogs(b.auth, { page: 1, pageSize: 2 });
        const page2 = await listAuditLogs(b.auth, { page: 2, pageSize: 2 });
        const page3 = await listAuditLogs(b.auth, { page: 3, pageSize: 2 });
        const page4 = await listAuditLogs(b.auth, { page: 4, pageSize: 2 });

        expect(page1.items.map((i) => i.action)).toEqual(['e', 'd']);
        expect(page2.items.map((i) => i.action)).toEqual(['c', 'b']);
        expect(page3.items.map((i) => i.action)).toEqual(['a']);
        expect(page4.items).toEqual([]);
        expect(page4.total).toBe(5);
    });

    it('can be narrowed to one kind of action', async () => {
        const b = await makeBusiness('Glow Salon');
        await writeEntries(b.auth.orgId, b.auth.userId, ['location.created', 'invite.sent', 'location.created']);
        const result = await listAuditLogs(b.auth, { page: 1, pageSize: 20, action: 'location.created' });
        expect(result.items).toHaveLength(2);
        expect(result.total).toBe(2);
    });

    it("never shows or counts another business's entries", async () => {
        const mine = await makeBusiness('Glow Salon');
        const other = await makeBusiness('Other Salon');
        await writeEntries(mine.auth.orgId, mine.auth.userId, ['mine']);
        await writeEntries(other.auth.orgId, other.auth.userId, ['theirs-1', 'theirs-2']);
        const result = await listAuditLogs(mine.auth, firstPage);
        expect(result.items.map((i) => i.action)).toEqual(['mine']);
        expect(result.total).toBe(1);
    });

    it('shows who did it, and no name for a person who no longer exists', async () => {
        const b = await makeBusiness('Glow Salon');
        await recordAuditEvent({ orgId: b.auth.orgId, actorId: b.auth.userId, action: 'by.owner' });
        await recordAuditEvent({ orgId: b.auth.orgId, actorId: String(new Types.ObjectId()), action: 'by.ghost' });
        await recordAuditEvent({ orgId: b.auth.orgId, action: 'by.system' });

        const items = (await listAuditLogs(b.auth, firstPage)).items;
        const byAction = Object.fromEntries(items.map((i) => [i.action, i]));
        expect(byAction['by.owner'].actorName).toBe('Owner of Glow Salon');
        expect(byAction['by.ghost'].actorName).toBeUndefined();
        expect(byAction['by.system'].actorId).toBeUndefined();
    });

    it('does not show the name of a person from another business', async () => {
        const mine = await makeBusiness('Glow Salon');
        const other = await makeBusiness('Other Salon');
        await recordAuditEvent({ orgId: mine.auth.orgId, actorId: other.auth.userId, action: 'odd.entry' });
        const [item] = (await listAuditLogs(mine.auth, firstPage)).items;
        expect(item.actorName).toBeUndefined();
    });

    it('gives each entry a readable date and only the fields that exist', async () => {
        const b = await makeBusiness('Glow Salon');
        await recordAuditEvent({ orgId: b.auth.orgId, action: 'plain.event' });
        const [item] = (await listAuditLogs(b.auth, firstPage)).items;
        expect(new Date(item.createdAt).toString()).not.toBe('Invalid Date');
        expect(item).not.toHaveProperty('entity');
        expect(item).not.toHaveProperty('ip');
    });

    it.each(['manager', 'staff'] as const)('refuses a %s (403)', async (role) => {
        const b = await makeBusiness('Glow Salon');
        await expect(listAuditLogs({ ...b.auth, role }, firstPage)).rejects.toMatchObject({ status: 403 });
    });

    it('keeps the same order when many entries are written at the same moment', async () => {
        const b = await makeBusiness('Glow Salon');
        const sameTime = new Date();
        await AuditLogModel.insertMany(
            ['one', 'two', 'three', 'four'].map((action) => ({ orgId: b.auth.orgId, action, createdAt: sameTime })),
        );
        const a = (await listAuditLogs(b.auth, firstPage)).items.map((i) => i.action);
        const again = (await listAuditLogs(b.auth, firstPage)).items.map((i) => i.action);
        expect(a).toEqual(again);
        expect(a).toEqual(['four', 'three', 'two', 'one']);
    });
});
