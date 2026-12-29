import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export type PhoneNormalizationResult =
    | { ok: true; e164: string; country: string }
    | { ok: false; reason: string };

/**
 * Normalizes a raw phone number into strict E.164 format (e.g., +919876543210).
 * Accepts numbers already starting with '+' or local numbers paired with a 2-letter defaultCountry.
 */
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
