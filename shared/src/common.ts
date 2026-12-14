/* It defines the basic rules that other files reuse: 
what a valid email, password, name and database id look like.
Why we need it: One place for each rule means the sign-up form 
and the server can never disagree. */

import { z } from 'zod';

// Small building blocks that the other schema files reuse, so a rule is written only once.

// An email address: spaces removed, converted to lowercase, and checked for a valid shape.
// Lowercase matters: 
export const emailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .email('Please enter a valid email address.')
    .max(254, 'That email address is too long.');

// A new password: at least 8 characters, with a letter and a number.
// The maximum of 72 is a limit of the bcrypt hashing method we will use in step 1.3.
export const passwordSchema = z
    .string()
    .min(8, 'Use at least 8 characters.')
    .max(72, 'Use at most 72 characters.')
    .regex(/[A-Za-z]/, 'Include at least one letter.')
    .regex(/\d/, 'Include at least one number.');

// The name of a person, for example "Priya Sharma".
export const personNameSchema = z
    .string()
    .trim()
    .min(1, 'Please enter a name.')
    .max(80, 'That name is too long.');

// The id MongoDB gives to every document: exactly 24 hexadecimal characters.
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'That id is not valid.');