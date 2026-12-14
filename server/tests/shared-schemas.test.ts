/* It checks the shared rules automatically. For example, an 
email is trimmed and lowercased, a password needs 8 characters 
with a letter and a number, a fake time zone like Mars/Base is refused
, and nobody can be invited as an owner.
Why we need it: These rules are the agreement between the website
 and the server. If someone changes one by accident later, 
 a test turns red before it reaches a real user.*/

import { describe, expect, it } from 'vitest';
import {
    acceptInviteSchema,
    createInviteSchema,
    createLocationSchema,
    emailSchema,
    loginSchema,
    objectIdSchema,
    passwordSchema,
    registerSchema,
    resetPasswordSchema,
    updateLocationSchema,
} from '@rd/shared';

// These tests protect the shared rules (the "contract" between the website and the server).
// If someone changes a rule by accident later, one of these tests turns red.

// A valid 24-character MongoDB id that we reuse in the tests below.
const VALID_ID = 'a'.repeat(24);

describe('emailSchema', () => {
    it('removes spaces and converts to lowercase', () => {
        // "Siddhi@Mail.com" and "siddhi@mail.com" must be the same account.
        expect(emailSchema.parse('  Siddhi@Mail.COM ')).toBe('siddhi@mail.com');
    });

    it('rejects text that is not an email address', () => {
        expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    });
});

describe('passwordSchema', () => {
    it('accepts 8 or more characters with a letter and a number', () => {
        expect(passwordSchema.safeParse('abcdefg1').success).toBe(true);
    });

    // Each row is [password, why it must be rejected].
    it.each([
        ['abc12', 'too short'],
        ['abcdefgh', 'has no number'],
        ['12345678', 'has no letter'],
        ['a1'.repeat(37), 'longer than 72 characters'],
    ])('rejects "%s" (%s)', (password) => {
        expect(passwordSchema.safeParse(password).success).toBe(false);
    });
});

describe('registerSchema', () => {
    const valid = {
        name: 'Priya Sharma',
        email: 'Priya@Smile.com',
        password: 'abcdefg1',
        organizationName: 'Smile Dental',
    };

    it('accepts a complete sign-up and lowercases the email', () => {
        const result = registerSchema.safeParse(valid);
        expect(result.success).toBe(true);
        if (result.success) expect(result.data.email).toBe('priya@smile.com');
    });

    it('rejects a sign-up without a business name', () => {
        expect(registerSchema.safeParse({ ...valid, organizationName: '' }).success).toBe(false);
    });
});

describe('loginSchema', () => {
    it('only needs a non-empty password (strength rules apply when it is created)', () => {
        expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x' }).success).toBe(true);
    });

    it('rejects an empty password', () => {
        expect(loginSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
    });
});

describe('resetPasswordSchema', () => {
    it('rejects a weak new password', () => {
        expect(resetPasswordSchema.safeParse({ token: 't', password: 'weak' }).success).toBe(false);
    });
});

describe('objectIdSchema', () => {
    it('accepts a 24-character hexadecimal id', () => {
        expect(objectIdSchema.safeParse(VALID_ID).success).toBe(true);
    });

    it('rejects anything else', () => {
        expect(objectIdSchema.safeParse('123').success).toBe(false);
    });
});

describe('location schemas', () => {
    it('accepts a location with a real time zone', () => {
        const input = { name: 'Smile Dental', timezone: 'Asia/Kolkata' };
        expect(createLocationSchema.safeParse(input).success).toBe(true);
    });

    it('rejects a time zone that does not exist', () => {
        const input = { name: 'Smile Dental', timezone: 'Mars/Base' };
        expect(createLocationSchema.safeParse(input).success).toBe(false);
    });

    it('rejects a one-letter location name', () => {
        expect(createLocationSchema.safeParse({ name: 'A', timezone: 'Asia/Kolkata' }).success).toBe(false);
    });

    it('needs at least one field when editing', () => {
        expect(updateLocationSchema.safeParse({}).success).toBe(false);
        expect(updateLocationSchema.safeParse({ name: 'New name' }).success).toBe(true);
    });
});

describe('invitation schemas', () => {
    it('accepts a manager invitation for one location', () => {
        const input = { email: 'a@b.com', role: 'manager', locationIds: [VALID_ID] };
        expect(createInviteSchema.safeParse(input).success).toBe(true);
    });

    it('never allows inviting someone as an owner', () => {
        const input = { email: 'a@b.com', role: 'owner', locationIds: [VALID_ID] };
        expect(createInviteSchema.safeParse(input).success).toBe(false);
    });

    it('needs at least one location', () => {
        const input = { email: 'a@b.com', role: 'staff', locationIds: [] };
        expect(createInviteSchema.safeParse(input).success).toBe(false);
    });

    it('rejects a location id that is not valid', () => {
        const input = { email: 'a@b.com', role: 'staff', locationIds: ['nope'] };
        expect(createInviteSchema.safeParse(input).success).toBe(false);
    });

    it('accepts an invited person choosing a name and a good password', () => {
        const input = { token: 'abc', name: 'Ravi', password: 'abcdefg1' };
        expect(acceptInviteSchema.safeParse(input).success).toBe(true);
    });
});