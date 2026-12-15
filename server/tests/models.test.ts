/* It runs 28 automatic checks on the five models: required fields, 
default values, which roles and statuses are allowed, that the 
password hash and reset tokens are hidden, that two accounts
 can't share an email, and that expired sessions are deleted 
 automatically. It checks all of this in memory, without touching 
 your database. */


import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { ROLES } from '@rd/shared';
import {
    AuditLogModel,
    LocationModel,
    OrganizationModel,
    SessionModel,
    UserModel,
} from '../src/models/index.js';

// These tests check the rules of each model WITHOUT a database: validateSync() looks at a
// document in memory and returns the problems it finds (or nothing if everything is fine).

// Creates a fresh, valid 24-character id each time.
const id = () => new Types.ObjectId();

// Returns a copy of an object without one field, to test that the field is required.
const without = (obj: Record<string, unknown>, field: string) => {
    const copy = { ...obj };
    delete copy[field];
    return copy;
};

describe('Organization model', () => {
    it('accepts a name and defaults the status to active', () => {
        const org = new OrganizationModel({ name: 'Smile Dental' });
        expect(org.validateSync()).toBeUndefined();
        expect(org.status).toBe('active');
    });

    it('needs a name of at least 2 characters', () => {
        expect(new OrganizationModel({}).validateSync()?.errors.name).toBeDefined();
        expect(new OrganizationModel({ name: 'A' }).validateSync()?.errors.name).toBeDefined();
    });

    it('rejects an unknown status', () => {
        const org = new OrganizationModel({ name: 'Smile Dental', status: 'deleted' });
        expect(org.validateSync()?.errors.status).toBeDefined();
    });
});

describe('Location model', () => {
    const valid = { orgId: id(), name: 'Main branch', timezone: 'Asia/Kolkata' };

    it('accepts a complete location', () => {
        expect(new LocationModel(valid).validateSync()).toBeUndefined();
    });

    it.each(['orgId', 'name', 'timezone'])('needs %s', (field) => {
        const doc = new LocationModel(without(valid, field));
        expect(doc.validateSync()?.errors[field]).toBeDefined();
    });
});

describe('User model', () => {
    const valid = {
        orgId: id(),
        name: 'Priya Sharma',
        email: '  Priya@Smile.COM ',
        passwordHash: 'x'.repeat(30),
        role: 'owner',
    };

    it('accepts a complete user, cleans the email and sets safe defaults', () => {
        const user = new UserModel(valid);
        expect(user.validateSync()).toBeUndefined();
        expect(user.email).toBe('priya@smile.com');
        expect(user.emailVerified).toBe(false);
        expect(user.isActive).toBe(true);
        expect(user.locationIds).toHaveLength(0);
    });

    it.each(['orgId', 'name', 'email', 'passwordHash', 'role'])('needs %s', (field) => {
        const doc = new UserModel(without(valid, field));
        expect(doc.validateSync()?.errors[field]).toBeDefined();
    });

    it('rejects a role that does not exist', () => {
        expect(new UserModel({ ...valid, role: 'admin' }).validateSync()?.errors.role).toBeDefined();
    });

    it('accepts every role from the shared list', () => {
        for (const role of ROLES) {
            expect(new UserModel({ ...valid, role }).validateSync()).toBeUndefined();
        }
    });

    it('hides the password hash and the token hashes from normal queries', () => {
        for (const field of ['passwordHash', 'emailVerifyTokenHash', 'resetTokenHash']) {
            expect(UserModel.schema.path(field).options.select).toBe(false);
        }
    });

    it('allows only one account per email', () => {
        const emailIsUnique = UserModel.schema
            .indexes()
            .some(([fields, options]) => 'email' in fields && options?.unique === true);
        expect(emailIsUnique).toBe(true);
    });
});

describe('Session model', () => {
    const valid = { userId: id(), orgId: id(), tokenHash: 'h'.repeat(64), expiresAt: new Date() };

    it('accepts a complete session', () => {
        expect(new SessionModel(valid).validateSync()).toBeUndefined();
    });

    it.each(['userId', 'orgId', 'tokenHash', 'expiresAt'])('needs %s', (field) => {
        const doc = new SessionModel(without(valid, field));
        expect(doc.validateSync()?.errors[field]).toBeDefined();
    });

    it('deletes expired sessions automatically', () => {
        const hasTtl = SessionModel.schema
            .indexes()
            .some(([fields, options]) => 'expiresAt' in fields && options?.expireAfterSeconds === 0);
        expect(hasTtl).toBe(true);
    });

    it('keeps every token hash unique', () => {
        const unique = SessionModel.schema
            .indexes()
            .some(([fields, options]) => 'tokenHash' in fields && options?.unique === true);
        expect(unique).toBe(true);
    });
});

describe('AuditLog model', () => {
    it('accepts an entry with an organisation and an action', () => {
        const entry = new AuditLogModel({ orgId: id(), action: 'location.created' });
        expect(entry.validateSync()).toBeUndefined();
    });

    it.each(['orgId', 'action'])('needs %s', (field) => {
        const doc = new AuditLogModel(without({ orgId: id(), action: 'location.created' }, field));
        expect(doc.validateSync()?.errors[field]).toBeDefined();
    });

    it('is add-only: it has createdAt but no updatedAt', () => {
        expect(AuditLogModel.schema.path('createdAt')).toBeDefined();
        expect(AuditLogModel.schema.path('updatedAt')).toBeUndefined();
    });
});