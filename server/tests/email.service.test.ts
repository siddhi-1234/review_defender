/* Runs 4 tests checking that the confirmation email has the right 
link and 24-hour text, the reset email has the link, 60 minutes, 
and "only once", special characters in tokens are URL-escaped, 
and a failing provider makes sendEmail return false instead of 
throwing. */

import { beforeEach, describe, expect, it } from 'vitest';
import {
    clearTestOutbox,
    getTestOutbox,
    sendEmail,
    sendPasswordResetEmail,
    sendVerificationEmail,
    setEmailProvider,
} from '../src/services/email.service.js';

const person = { name: 'Priya', email: 'priya@smile.com' };

beforeEach(() => clearTestOutbox());

describe('email service (console provider in tests)', () => {
    it('keeps a verification email in the test outbox with a working link', async () => {
        const sent = await sendVerificationEmail(person, 'abc_DEF-123', 24);
        expect(sent).toBe(true);
        const [email] = getTestOutbox();
        expect(email.to).toBe('priya@smile.com');
        expect(email.subject).toContain('Confirm your email');
        expect(email.text).toContain('http://localhost:3000/verify-email?token=abc_DEF-123');
        expect(email.text).toContain('24 hours');
    });

    it('builds the password reset email with a one-hour, single-use link', async () => {
        await sendPasswordResetEmail(person, 'tok123');
        const [email] = getTestOutbox();
        expect(email.text).toContain('http://localhost:3000/reset-password?token=tok123');
        expect(email.text).toContain('60 minutes');
        expect(email.text).toContain('only once');
    });

    it('puts special characters in the token safely inside the link', async () => {
        await sendVerificationEmail(person, 'a b&c');
        expect(getTestOutbox()[0].text).toContain('token=a%20b%26c');
    });

    it('never throws when the provider fails; it just reports false', async () => {
        const original = { send: async () => { } };
        setEmailProvider({ send: async () => { throw new Error('provider down'); } });
        await expect(sendEmail({ to: 'a@b.com', subject: 's', text: 't' })).resolves.toBe(false);
        setEmailProvider(original);
    });
});