import { z } from 'zod'

const IsoInstantSchema = z.iso.datetime({ offset: true })
const IdentifierSchema = z.string().min(1).max(200)

export const FacilitySchema = z
  .object({
    facilityId: IdentifierSchema,
    name: z.string().min(1),
    facilityType: z.string().min(1),
    ownership: z.string(),
    region: z.string(),
    province: z.string(),
    cityMunicipality: z.string(),
    barangay: z.string(),
    address: z.string(),
    latitude: z.number().min(4).max(22).nullable(),
    longitude: z.number().min(116).max(127).nullable(),
    coordinatePrecision: z.enum(['exact', 'approximate', 'unknown']),
    phone: z.string().nullable(),
    sourceId: IdentifierSchema.nullish(),
    sourceUpdatedAt: IsoInstantSchema.nullable(),
    sourceUrl: z.url(),
  })
  .strict()
export type Facility = z.infer<typeof FacilitySchema>

/**
 * What a second source records for the same facility, verbatim. The facility's
 * own fields keep the primary source's values; `filledFields` names the ones
 * the primary leaves blank and this record supplies.
 */
export const SecondaryRecordSchema = z
  .object({
    facilityId: IdentifierSchema,
    filledFields: z.array(z.string()),
    province: z.string().nullable(),
    cityMunicipality: z.string().nullable(),
    address: z.string().nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    serviceCapability: z.string().nullable(),
    bedCapacity: z.number().int().min(0).nullable(),
    sourceId: IdentifierSchema.nullish(),
    sourceUpdatedAt: IsoInstantSchema.nullable(),
    sourceUrl: z.url(),
  })
  .strict()
export type SecondaryRecord = z.infer<typeof SecondaryRecordSchema>

export const HospitalFacilitySchema = FacilitySchema.extend({
  email: z.string().nullish(),
  website: z.string().nullish(),
  serviceCapability: z.string().nullish(),
  bedCapacity: z.number().int().min(0).nullish(),
  /**
   * Category slugs assigned by the data lane, '|'-joined. A facility may hold
   * several non-mutually-exclusive categories (e.g. hospital, dialysis,
   * animal-bite, tb-dots). Null when the source records no category.
   */
  categories: z.string().nullish(),
  /**
   * Human-readable per-category accreditation validity as recorded by the
   * source, rendered as 'slug YYYY-MM-DD' pairs joined by '; '.
   */
  accreditationExpiries: z.string().nullish(),
  /** Set when two sources record this facility; null for a single source. */
  secondaryRecord: SecondaryRecordSchema.nullish(),
})
export type HospitalFacility = z.infer<typeof HospitalFacilitySchema>
