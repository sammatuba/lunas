import { type HospitalFacility, HospitalFacilitySchema } from '@lunas/contracts'

/**
 * Client-safe registry record parsing: used by the server registry loader
 * (which reads the committed artifacts at build time). No Node-only imports
 * allowed here — this module also runs in the browser.
 */

export interface ParsedRegistry {
  facilities: HospitalFacility[]
  invalidRows: number
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function coordinatePrecisionOf(value: unknown): 'approximate' | 'exact' | 'unknown' {
  return value === 'exact' || value === 'approximate' ? value : 'unknown'
}

export function isoInstantOrNull(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  return ISO_INSTANT_PATTERN.test(value) ? value : null
}

const ISO_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

function secondaryRecordOf(value: unknown) {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const record = value as Record<string, unknown>
  return {
    address: textOrNull(record.address),
    bedCapacity: numberOrNull(record.bedCapacity),
    cityMunicipality: textOrNull(record.cityMunicipality),
    email: textOrNull(record.email),
    facilityId: textOrNull(record.facilityId) ?? '',
    filledFields: Array.isArray(record.filledFields) ? record.filledFields : [],
    phone: textOrNull(record.phone),
    province: textOrNull(record.province),
    serviceCapability: textOrNull(record.serviceCapability),
    sourceId: textOrNull(record.sourceId),
    sourceUpdatedAt: isoInstantOrNull(record.sourceUpdatedAt),
    sourceUrl: textOrNull(record.sourceUrl) ?? '',
  }
}

function normalizeRow(row: Record<string, unknown>) {
  return {
    accreditationExpiries: textOrNull(row.accreditationExpiries),
    address: textOrNull(row.address) ?? '',
    barangay: textOrNull(row.barangay) ?? '',
    bedCapacity: numberOrNull(row.bedCapacity),
    categories: textOrNull(row.categories),
    cityMunicipality: textOrNull(row.cityMunicipality) ?? '',
    coordinatePrecision: coordinatePrecisionOf(row.coordinatePrecision),
    email: textOrNull(row.email),
    facilityId: textOrNull(row.facilityId) ?? '',
    facilityType: textOrNull(row.facilityType) ?? '',
    latitude: numberOrNull(row.latitude),
    longitude: numberOrNull(row.longitude),
    name: textOrNull(row.name) ?? '',
    ownership: textOrNull(row.ownership) ?? '',
    phone: textOrNull(row.phone),
    province: textOrNull(row.province) ?? '',
    region: textOrNull(row.region) ?? '',
    secondaryRecord: secondaryRecordOf(row.secondaryRecord),
    serviceCapability: textOrNull(row.serviceCapability),
    sourceId: textOrNull(row.sourceId),
    sourceUpdatedAt: isoInstantOrNull(row.sourceUpdatedAt),
    sourceUrl: textOrNull(row.sourceUrl) ?? '',
    website: textOrNull(row.website),
  }
}

export function parseFacilityRows(rows: unknown[]): ParsedRegistry {
  const facilities: HospitalFacility[] = []
  let invalidRows = 0
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) {
      invalidRows += 1
      continue
    }
    const parsed = HospitalFacilitySchema.safeParse(normalizeRow(row as Record<string, unknown>))
    if (parsed.success) {
      facilities.push(parsed.data)
    } else {
      invalidRows += 1
    }
  }
  return { facilities, invalidRows }
}
