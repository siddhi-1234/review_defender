import { z } from 'zod';

export const CONSENT_STATUSES = ['opted_in', 'opted_out', 'pending'] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

export const CONSENT_SOURCES = ['manual', 'csv_import', 'service_event', 'sms_stop'] as const;
export type ConsentSource = (typeof CONSENT_SOURCES)[number];

export const FREQUENCY_CAP_DAYS = 90;

export const createCustomerSchema = z.object({
    locationId: z.string().trim().min(1, 'Please select a location.'),
    name: z.string().trim().min(1, 'Please enter the customer name.').max(120),
    phone: z.string().trim().min(5, 'Please enter a valid phone number.').max(30),
    defaultCountry: z.string().trim().length(2).optional().default('IN'),
    email: z.string().trim().email('Please enter a valid email address.').max(200).optional().or(z.literal('')),
    consentGiven: z.boolean().default(true),
    notes: z.string().trim().max(500).optional(),
});
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const updateConsentSchema = z.object({
    consentStatus: z.enum(['opted_in', 'opted_out']),
    reason: z.string().trim().max(250).optional(),
});
export type UpdateConsentInput = z.infer<typeof updateConsentSchema>;

export const csvCustomerRowSchema = z.object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().min(1).max(30),
    email: z.string().trim().max(200).optional().default(''),
    consent: z.union([z.boolean(), z.string()]).optional().default(true),
    notes: z.string().trim().max(500).optional().default(''),
});
export type CsvCustomerRowInput = z.infer<typeof csvCustomerRowSchema>;

export const csvImportRequestSchema = z.object({
    locationId: z.string().trim().min(1, 'Please select a location.'),
    defaultCountry: z.string().trim().length(2).optional().default('IN'),
    rows: z
        .array(z.record(z.unknown()))
        .min(1, 'CSV file must contain at least 1 row.')
        .max(1000, 'Maximum 1,000 rows per import batch.'),
});
export type CsvImportRequest = z.infer<typeof csvImportRequestSchema>;

export interface CsvImportRowReport {
    rowNumber: number;
    name: string;
    rawPhone: string;
    phoneE164?: string;
    status: 'imported' | 'duplicate' | 'invalid';
    reason?: string;
    customerId?: string;
}

export interface CsvImportReport {
    totalRows: number;
    importedCount: number;
    duplicateCount: number;
    invalidCount: number;
    rows: CsvImportRowReport[];
}

export const createApiKeySchema = z.object({
    name: z.string().trim().min(2, 'Key name must be at least 2 characters.').max(80),
    locationId: z.string().trim().optional(),
});
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

export const serviceEventIntakeSchema = z.object({
    externalEventId: z.string().trim().min(1, 'externalEventId is required.').max(120),
    locationId: z.string().trim().min(1, 'locationId is required.'),
    customerName: z.string().trim().min(1, 'customerName is required.').max(120),
    phone: z.string().trim().min(5, 'phone is required.').max(30),
    defaultCountry: z.string().trim().length(2).optional().default('IN'),
    email: z.string().trim().email().max(200).optional().or(z.literal('')),
    serviceDate: z.string().datetime().optional(),
    consentGiven: z.boolean().default(true),
    metadata: z.record(z.unknown()).optional(),
});
export type ServiceEventIntakeInput = z.infer<typeof serviceEventIntakeSchema>;

export interface CustomerDTO {
    id: string;
    orgId: string;
    locationId: string;
    name: string;
    phoneE164: string;
    email?: string;
    consentStatus: ConsentStatus;
    consentSource: ConsentSource;
    consentUpdatedAt: string;
    lastRequestSentAt: string | null;
    eligibleForRequest: boolean;
    ineligibleReason?: 'opted_out' | 'pending_consent' | 'frequency_cap';
    daysUntilEligible?: number;
    createdAt: string;
}
