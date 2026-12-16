import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

// How much work the computer does to hash one password. Each +1 doubles the time.
// 12 takes a fraction of a second: fast enough for one person logging in, but slow enough
// to make guessing millions of passwords very expensive for an attacker.
// In automatic tests we use the minimum (4) so the tests run quickly.
const COST = env.NODE_ENV === 'test' ? 4 : 12;

// bcrypt only reads the first 72 BYTES of a password. A letter like "é" or an emoji uses more
// than one byte, so a password of 72 characters can be longer than 72 bytes. We refuse those
// instead of silently ignoring the end of the password.
const MAX_PASSWORD_BYTES = 72;

// Turns a password into a "hash": a scrambled text that cannot be turned back into the password.
// This is the only thing we store in the database (never the password itself).
export async function hashPassword(password: string): Promise<string> {
    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
        throw AppError.badRequest('That password is too long. Please use a shorter one.');
    }
    // bcrypt adds a random "salt" by itself, so the same password gives a different hash each time.
    return bcrypt.hash(password, COST);
}

// Checks a typed password against the stored hash. Returns true only if they match.
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
    // A password this long can never have been saved, so it cannot be correct.
    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) return false;
    return bcrypt.compare(password, hash);
}