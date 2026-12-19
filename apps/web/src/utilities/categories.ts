/**
 * The facility category taxonomy for the combined registry.
 *
 * Categories are NOT mutually exclusive: one facility can be an accredited
 * hospital, animal bite package provider, and YAKAP clinic at once. NHFR rows
 * record no category column, so their registry facilityType maps to the
 * equivalent category; PhilHealth rows carry the slugs their accreditation
 * lists grant them.
 *
 * Groups exist for progressive disclosure: seven human-scale buckets the
 * visitor can scan, each expanding to the specific categories it holds.
 */

export type CategoryGroupId =
  | 'hospitals'
  | 'everyday'
  | 'mother-child'
  | 'emergency'
  | 'chronic'
  | 'infectious'
  | 'diagnostics'

export interface CategoryGroupMeta {
  id: CategoryGroupId
  label: string
  description: string
}

export const CATEGORY_GROUPS: CategoryGroupMeta[] = [
  {
    id: 'hospitals',
    label: 'Hospitals',
    description: 'DOH-registered hospitals and PhilHealth-accredited infirmaries',
  },
  {
    id: 'emergency',
    label: 'Animal bite & emergency',
    description: 'Anti-rabies vaccination providers and ambulance services',
  },
  {
    id: 'everyday',
    label: 'Everyday care',
    description: 'Primary care, medicine packages, dental and optometry',
  },
  {
    id: 'mother-child',
    label: 'Mother & child',
    description: 'Maternity, ultrasound, family planning and nutrition care',
  },
  {
    id: 'chronic',
    label: 'Dialysis & chronic care',
    description: 'Dialysis, cancer, HIV and substance-use treatment',
  },
  {
    id: 'infectious',
    label: 'Infectious disease',
    description: 'TB-DOTS, malaria, COVID-19 testing and isolation units',
  },
  {
    id: 'diagnostics',
    label: 'Lab, tests & procedures',
    description: 'Clinical laboratories, cancer screening and day surgery',
  },
]

export interface FacilityCategoryMeta {
  slug: string
  label: string
  group: CategoryGroupId
}

export const FACILITY_CATEGORIES: FacilityCategoryMeta[] = [
  { slug: 'hospital', label: 'Hospital', group: 'hospitals' },
  { slug: 'animal-bite', label: 'Animal bite', group: 'emergency' },
  { slug: 'ambulance', label: 'Ambulance', group: 'emergency' },
  { slug: 'yakap', label: 'YAKAP primary care', group: 'everyday' },
  { slug: 'gamot', label: 'GAMOT medicine', group: 'everyday' },
  { slug: 'dental', label: 'Dental', group: 'everyday' },
  { slug: 'optometry', label: 'Optometry', group: 'everyday' },
  { slug: 'maternity', label: 'Maternity', group: 'mother-child' },
  { slug: 'postpartum', label: 'Postpartum ultrasound', group: 'mother-child' },
  { slug: 'antenatal', label: 'Antenatal ultrasound', group: 'mother-child' },
  { slug: 'transvaginal-ultrasound', label: 'Transvaginal ultrasound', group: 'mother-child' },
  { slug: 'pelvic-ultrasound', label: 'Pelvic ultrasound', group: 'mother-child' },
  { slug: 'family-planning', label: 'Family planning', group: 'mother-child' },
  { slug: 'malnutrition', label: 'Malnutrition care', group: 'mother-child' },
  { slug: 'dialysis', label: 'Dialysis', group: 'chronic' },
  { slug: 'cancer-treatment', label: 'Cancer treatment', group: 'chronic' },
  { slug: 'hiv-treatment', label: 'HIV treatment', group: 'chronic' },
  { slug: 'drug-rehab', label: 'Drug rehabilitation', group: 'chronic' },
  { slug: 'tb-dots', label: 'TB-DOTS', group: 'infectious' },
  { slug: 'malaria', label: 'Malaria', group: 'infectious' },
  { slug: 'covid-testing', label: 'COVID-19 testing', group: 'infectious' },
  { slug: 'community-isolation', label: 'Community isolation', group: 'infectious' },
  { slug: 'covid-home-care', label: 'COVID-19 home care', group: 'infectious' },
  { slug: 'clinical-laboratory', label: 'Clinical laboratory', group: 'diagnostics' },
  { slug: 'cancer-screening', label: 'Cancer screening', group: 'diagnostics' },
  { slug: 'ambulatory-surgery', label: 'Ambulatory surgery', group: 'diagnostics' },
]

const CATEGORY_BY_SLUG = new Map(FACILITY_CATEGORIES.map((category) => [category.slug, category]))

// NHFR rows record no category column; their registry facilityType carries
// the equivalent information. Exact recorded values ('Hospital',
// 'Animal Bite Treatment Center').
const FACILITY_TYPE_FALLBACK: Record<string, string> = {
  hospital: 'hospital',
  'animal bite treatment center': 'animal-bite',
}

/** Category slugs for a registry row: recorded categories (or the parquet's
 * resolved column, which discovery rows carry instead), else the facilityType
 * fallback; unknown rows return an empty set. */
export function categorySlugsOf(facility: {
  categories?: string | null
  categoriesResolved?: string | null
  facilityType: string
}): string[] {
  const recorded = facility.categories ?? facility.categoriesResolved
  if (recorded) {
    return recorded.split('|').filter(Boolean)
  }
  const fallback = FACILITY_TYPE_FALLBACK[facility.facilityType.trim().toLowerCase()]
  return fallback ? [fallback] : []
}

export function categoryLabel(slug: string): string {
  return CATEGORY_BY_SLUG.get(slug)?.label ?? slug
}

export function categoryGroup(slug: string): CategoryGroupId | null {
  return CATEGORY_BY_SLUG.get(slug)?.group ?? null
}
