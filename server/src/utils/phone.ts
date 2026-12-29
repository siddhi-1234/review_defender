/* Turns any raw phone string (local format like 9876543210 with a 
default country code, or international +91...) into a strict E.164 
phone number (+919876543210) using libphonenumber-js, or returns a 
clear reason why the number is invalid. */

import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export type PhoneNormalizationResult =
    | { ok: true; e164: string; country: string }
    | { ok: false; reason: string };


export function normalizePhoneToE164(
    rawPhone: string,
    defaultCountry: string = 'IN',
): PhoneNormalizationResult {
    const cleaned = rawPhone.trim();
    if (!cleaned) {
        return { ok: false, reason: 'Phone number is empty.' };
    }

    const country = (defaultCountry.trim().toUpperCase() || 'IN') as CountryCode;
    const parsed = cleaned.startsWith('+')
        ? parsePhoneNumberFromString(cleaned)
        : parsePhoneNumberFromString(cleaned, country);

    if (!parsed || !parsed.isValid()) {
        return { ok: false, reason: `Invalid phone number "${rawPhone}".` };
    }

    return {
        ok: true,
        e164: parsed.number, // Strict E.164 string
        country: parsed.country ?? country,
    };
}
