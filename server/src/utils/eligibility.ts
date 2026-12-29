import { FREQUENCY_CAP_DAYS, type ConsentStatus } from '@rd/shared';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface EligibilityInput {
    consentStatus: ConsentStatus;
    isOptedOutAtLocation: boolean;
    lastRequestSentAt?: Date | string | null;
}

export interface EligibilityResult {
    eligible: boolean;
    reason?: 'opted_out' | 'pending_consent' | 'frequency_cap';
    daysRemaining?: number;
}

/**
 * Evaluates whether a customer at a given location can receive a review request right now.
 * Rules:
 *  1. Per-location opt-out list or customer consentStatus === 'opted_out' immediately blocks.
 *  2. 'pending' consent blocks until explicit opt-in.
 *  3. If a request was sent within the last 90 days (< 90 full days elapsed), blocks with remaining days.
 */
export function evaluateRequestEligibility(
    input: EligibilityInput,
    now: Date = new Date(),
): EligibilityResult {
    if (input.isOptedOutAtLocation || input.consentStatus === 'opted_out') {
        return { eligible: false, reason: 'opted_out' };
    }

    if (input.consentStatus !== 'opted_in') {
        return { eligible: false, reason: 'pending_consent' };
    }

    if (input.lastRequestSentAt) {
        const lastSent =
            input.lastRequestSentAt instanceof Date
                ? input.lastRequestSentAt
                : new Date(input.lastRequestSentAt);

        const elapsedMs = now.getTime() - lastSent.getTime();
        const capWindowMs = FREQUENCY_CAP_DAYS * MS_PER_DAY;

        if (elapsedMs < capWindowMs) {
            const daysRemaining = Math.max(1, Math.ceil((capWindowMs - elapsedMs) / MS_PER_DAY));
            return {
                eligible: false,
                reason: 'frequency_cap',
                daysRemaining,
            };
        }
    }

    return { eligible: true };
}
