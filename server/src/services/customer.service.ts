/* Business logic for customer creation, CSV batch imports with validation
   reports, per-location opt-out enforcement, 90-day cap evaluation, and
   idempotent service-event ingestion. */

import type {
    ConsentSource,
    ConsentStatus,
    CreateCustomerInput,
    CsvImportReport,
    CsvImportRequest,
    CsvImportRowReport,
    CustomerDTO,
    Paginated,
    ServiceEventIntakeInput,
    UpdateConsentInput,
} from '@rd/shared';
import { csvCustomerRowSchema } from '@rd/shared';
import type { AuthContext } from '../middleware/authenticate.js';
import type { ApiKeyContext } from '../middleware/requireApiKey.js';
import { CustomerModel, LocationModel, OptOutModel, ServiceEventModel } from '../models/index.js';
import { recordAuditEvent } from './audit.service.js';
import { AppError } from '../utils/AppError.js';
import { evaluateRequestEligibility } from '../utils/eligibility.js';
import { normalizePhoneToE164 } from '../utils/phone.js';

function toCustomerDTO(
    doc: {
        _id: unknown;
        orgId: unknown;
        locationId: unknown;
        name: string;
        phoneE164: string;
        email?: string | null;
        consentStatus: ConsentStatus;
        consentSource: ConsentSource;
        consentUpdatedAt: Date;
        lastRequestSentAt?: Date | null;
        createdAt: Date;
    },
    isOptedOutAtLocation: boolean,
): CustomerDTO {
    const eligibility = evaluateRequestEligibility({
        consentStatus: doc.consentStatus,
        isOptedOutAtLocation,
        lastRequestSentAt: doc.lastRequestSentAt ?? null,
    });

    return {
        id: String(doc._id),
        orgId: String(doc.orgId),
        locationId: String(doc.locationId),
        name: doc.name,
        phoneE164: doc.phoneE164,
        email: doc.email ?? undefined,
        consentStatus: isOptedOutAtLocation ? 'opted_out' : doc.consentStatus,
        consentSource: doc.consentSource,
        consentUpdatedAt: doc.consentUpdatedAt.toISOString(),
        lastRequestSentAt: doc.lastRequestSentAt ? doc.lastRequestSentAt.toISOString() : null,
        eligibleForRequest: eligibility.eligible,
        ineligibleReason: eligibility.reason,
        daysUntilEligible: eligibility.daysRemaining,
        createdAt: doc.createdAt.toISOString(),
    };
}

async function assertLocationBelongsToOrg(orgId: string, locationId: string) {
    const location = await LocationModel.findOne({ _id: locationId, orgId }).lean();
    if (!location) {
        throw new AppError(404, 'LOCATION_NOT_FOUND', 'Location not found in this organization.');
    }
    return location;
}

function parseBooleanConsent(raw: unknown): boolean {
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
        const val = raw.trim().toLowerCase();
        if (['false', '0', 'no', 'n', 'opted_out', 'opt_out'].includes(val)) return false;
    }
    return true;
}

export async function listCustomers(
    auth: AuthContext,
    query: {
        page?: number;
        pageSize?: number;
        locationId?: string;
        consentStatus?: string;
        search?: string;
    },
): Promise<Paginated<CustomerDTO>> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));

    const filter: Record<string, unknown> = { orgId: auth.orgId };
    if (query.locationId) {
        filter.locationId = query.locationId;
    }
    if (query.consentStatus && ['opted_in', 'opted_out', 'pending'].includes(query.consentStatus)) {
        filter.consentStatus = query.consentStatus;
    }
    if (query.search && query.search.trim().length > 0) {
        const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
            { name: { $regex: escaped, $options: 'i' } },
            { phoneE164: { $regex: escaped, $options: 'i' } },
        ];
    }

    const [total, docs] = await Promise.all([
        CustomerModel.countDocuments(filter),
        CustomerModel.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize)
            .lean(),
    ]);

    const optOuts = await OptOutModel.find({
        orgId: auth.orgId,
        phoneE164: { $in: docs.map((d) => d.phoneE164) },
    }).lean();

    const optOutSet = new Set(optOuts.map((o) => `${String(o.locationId)}:${o.phoneE164}`));

    return {
        items: docs.map((doc) =>
            toCustomerDTO(doc, optOutSet.has(`${String(doc.locationId)}:${doc.phoneE164}`)),
        ),
        page,
        pageSize,
        total,
    };
}

export async function createCustomer(
    auth: AuthContext,
    input: CreateCustomerInput,
): Promise<CustomerDTO> {
    await assertLocationBelongsToOrg(auth.orgId, input.locationId);

    const normalized = normalizePhoneToE164(input.phone, input.defaultCountry);
    if (!normalized.ok) {
        throw new AppError(400, 'INVALID_PHONE', normalized.reason);
    }

    const existing = await CustomerModel.findOne({
        orgId: auth.orgId,
        locationId: input.locationId,
        phoneE164: normalized.e164,
    }).lean();

    if (existing) {
        throw new AppError(
            409,
            'DUPLICATE_CUSTOMER',
            `A customer with phone ${normalized.e164} already exists at this location.`,
        );
    }

    const optedOutRecord = await OptOutModel.findOne({
        orgId: auth.orgId,
        locationId: input.locationId,
        phoneE164: normalized.e164,
    }).lean();

    const effectiveConsent: ConsentStatus = optedOutRecord
        ? 'opted_out'
        : input.consentGiven
            ? 'opted_in'
            : 'pending';

    const doc = await CustomerModel.create({
        orgId: auth.orgId,
        locationId: input.locationId,
        name: input.name,
        phoneE164: normalized.e164,
        email: input.email || undefined,
        consentStatus: effectiveConsent,
        consentSource: 'manual',
        consentUpdatedAt: new Date(),
        notes: input.notes,
    });

    await recordAuditEvent({
        orgId: auth.orgId,
        actorUserId: auth.userId,
        action: 'customer.created',
        targetType: 'Customer',
        targetId: String(doc._id),
        metadata: { locationId: input.locationId, phoneE164: normalized.e164, consentStatus: effectiveConsent },
    });

    return toCustomerDTO(doc, Boolean(optedOutRecord));
}

export async function importCustomersCsv(
    auth: AuthContext,
    input: CsvImportRequest,
): Promise<CsvImportReport> {
    await assertLocationBelongsToOrg(auth.orgId, input.locationId);

    // Preload existing phone numbers & opt-outs for this location so 500+ rows validate in O(1) lookups
    const [existingCustomers, existingOptOuts] = await Promise.all([
        CustomerModel.find({ orgId: auth.orgId, locationId: input.locationId }, { phoneE164: 1 }).lean(),
        OptOutModel.find({ orgId: auth.orgId, locationId: input.locationId }, { phoneE164: 1 }).lean(),
    ]);

    const knownPhones = new Set(existingCustomers.map((c) => c.phoneE164));
    const optOutPhones = new Set(existingOptOuts.map((o) => o.phoneE164));

    const reportRows: CsvImportRowReport[] = [];
    const docsToInsert: Array<Record<string, unknown>> = [];
    let duplicateCount = 0;
    let invalidCount = 0;

    for (let idx = 0; idx < input.rows.length; idx++) {
        const rowNumber = idx + 1;
        const raw = input.rows[idx] ?? {};
        const parsedRow = csvCustomerRowSchema.safeParse({
            name: raw.name ?? raw.Name ?? raw.customerName ?? '',
            phone: raw.phone ?? raw.Phone ?? raw.mobile ?? raw.Mobile ?? '',
            email: raw.email ?? raw.Email ?? '',
            consent: raw.consent ?? raw.Consent ?? true,
            notes: raw.notes ?? raw.Notes ?? '',
        });

        if (!parsedRow.success) {
            invalidCount += 1;
            reportRows.push({
                rowNumber,
                name: String(raw.name ?? raw.Name ?? ''),
                rawPhone: String(raw.phone ?? raw.Phone ?? ''),
                status: 'invalid',
                reason: 'Missing required name or phone column.',
            });
            continue;
        }

        const normalized = normalizePhoneToE164(parsedRow.data.phone, input.defaultCountry);
        if (!normalized.ok) {
            invalidCount += 1;
            reportRows.push({
                rowNumber,
                name: parsedRow.data.name,
                rawPhone: parsedRow.data.phone,
                status: 'invalid',
                reason: normalized.reason,
            });
            continue;
        }

        if (knownPhones.has(normalized.e164)) {
            duplicateCount += 1;
            reportRows.push({
                rowNumber,
                name: parsedRow.data.name,
                rawPhone: parsedRow.data.phone,
                phoneE164: normalized.e164,
                status: 'duplicate',
                reason: 'Phone number already exists in this location or earlier in the CSV.',
            });
            continue;
        }

        knownPhones.add(normalized.e164);

        const isOptedOut = optOutPhones.has(normalized.e164);
        const csvConsent = parseBooleanConsent(parsedRow.data.consent);
        const consentStatus: ConsentStatus = isOptedOut
            ? 'opted_out'
            : csvConsent
                ? 'opted_in'
                : 'pending';

        docsToInsert.push({
            orgId: auth.orgId,
            locationId: input.locationId,
            name: parsedRow.data.name,
            phoneE164: normalized.e164,
            email: parsedRow.data.email || undefined,
            consentStatus,
            consentSource: 'csv_import',
            consentUpdatedAt: new Date(),
            notes: parsedRow.data.notes || undefined,
        });

        reportRows.push({
            rowNumber,
            name: parsedRow.data.name,
            rawPhone: parsedRow.data.phone,
            phoneE164: normalized.e164,
            status: 'imported',
        });
    }

    if (docsToInsert.length > 0) {
        const inserted = await CustomerModel.insertMany(docsToInsert, { ordered: false });
        let insertIdx = 0;
        for (const row of reportRows) {
            if (row.status === 'imported' && inserted[insertIdx]) {
                row.customerId = String(inserted[insertIdx]._id);
                insertIdx += 1;
            }
        }
    }

    await recordAuditEvent({
        orgId: auth.orgId,
        actorUserId: auth.userId,
        action: 'customer.csv_imported',
        targetType: 'Location',
        targetId: input.locationId,
        metadata: {
            totalRows: input.rows.length,
            importedCount: docsToInsert.length,
            duplicateCount,
            invalidCount,
        },
    });

    return {
        totalRows: input.rows.length,
        importedCount: docsToInsert.length,
        duplicateCount,
        invalidCount,
        rows: reportRows,
    };
}

export async function updateCustomerConsent(
    auth: AuthContext,
    customerId: string,
    input: UpdateConsentInput,
): Promise<CustomerDTO> {
    const customer = await CustomerModel.findOne({ _id: customerId, orgId: auth.orgId });
    if (!customer) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
    }

    customer.consentStatus = input.consentStatus;
    customer.consentSource = 'manual';
    customer.consentUpdatedAt = new Date();
    await customer.save();

    if (input.consentStatus === 'opted_out') {
        await OptOutModel.updateOne(
            {
                orgId: auth.orgId,
                locationId: customer.locationId,
                phoneE164: customer.phoneE164,
            },
            {
                $set: {
                    reason: input.reason || 'Opted out manually',
                    source: 'manual',
                    optedOutAt: new Date(),
                },
            },
            { upsert: true },
        );
    } else {
        await OptOutModel.deleteOne({
            orgId: auth.orgId,
            locationId: customer.locationId,
            phoneE164: customer.phoneE164,
        });
    }

    await recordAuditEvent({
        orgId: auth.orgId,
        actorUserId: auth.userId,
        action: `customer.${input.consentStatus}`,
        targetType: 'Customer',
        targetId: String(customer._id),
        metadata: { phoneE164: customer.phoneE164, reason: input.reason },
    });

    return toCustomerDTO(customer, input.consentStatus === 'opted_out');
}

export async function ingestServiceEvent(
    apiKeyAuth: ApiKeyContext,
    input: ServiceEventIntakeInput,
) {
    // If the API key is locked to one location, enforce that location strictly
    if (apiKeyAuth.locationId && apiKeyAuth.locationId !== input.locationId) {
        throw new AppError(
            403,
            'API_KEY_LOCATION_MISMATCH',
            'This API key is not authorized for the specified location.',
        );
    }

    await assertLocationBelongsToOrg(apiKeyAuth.orgId, input.locationId);

    // Idempotency check: return existing event result if externalEventId was already processed
    const existingEvent = await ServiceEventModel.findOne({
        orgId: apiKeyAuth.orgId,
        externalEventId: input.externalEventId,
    }).lean();

    if (existingEvent) {
        return {
            idempotentReplay: true,
            eventId: String(existingEvent._id),
            customerId: String(existingEvent.customerId),
            eligibleForRequest: existingEvent.eligibleForRequest,
            skipReason: existingEvent.skipReason ?? undefined,
        };
    }

    const normalized = normalizePhoneToE164(input.phone, input.defaultCountry);
    if (!normalized.ok) {
        throw new AppError(400, 'INVALID_PHONE', normalized.reason);
    }

    const optedOutRecord = await OptOutModel.findOne({
        orgId: apiKeyAuth.orgId,
        locationId: input.locationId,
        phoneE164: normalized.e164,
    }).lean();

    let customer = await CustomerModel.findOne({
        orgId: apiKeyAuth.orgId,
        locationId: input.locationId,
        phoneE164: normalized.e164,
    });

    if (!customer) {
        const initialConsent: ConsentStatus = optedOutRecord
            ? 'opted_out'
            : input.consentGiven
                ? 'opted_in'
                : 'pending';

        customer = await CustomerModel.create({
            orgId: apiKeyAuth.orgId,
            locationId: input.locationId,
            name: input.customerName,
            phoneE164: normalized.e164,
            email: input.email || undefined,
            consentStatus: initialConsent,
            consentSource: 'service_event',
            consentUpdatedAt: new Date(),
        });
    } else if (!optedOutRecord && customer.consentStatus === 'pending' && input.consentGiven) {
        customer.consentStatus = 'opted_in';
        customer.consentSource = 'service_event';
        customer.consentUpdatedAt = new Date();
        await customer.save();
    }

    const eligibility = evaluateRequestEligibility({
        consentStatus: customer.consentStatus,
        isOptedOutAtLocation: Boolean(optedOutRecord),
        lastRequestSentAt: customer.lastRequestSentAt ?? null,
    });

    const eventDoc = await ServiceEventModel.create({
        orgId: apiKeyAuth.orgId,
        locationId: input.locationId,
        customerId: customer._id,
        externalEventId: input.externalEventId,
        serviceDate: input.serviceDate ? new Date(input.serviceDate) : new Date(),
        eligibleForRequest: eligibility.eligible,
        skipReason: eligibility.reason,
        metadata: input.metadata,
    });

    return {
        idempotentReplay: false,
        eventId: String(eventDoc._id),
        customerId: String(customer._id),
        phoneE164: normalized.e164,
        eligibleForRequest: eligibility.eligible,
        skipReason: eligibility.reason,
        daysUntilEligible: eligibility.daysRemaining,
    };
}
