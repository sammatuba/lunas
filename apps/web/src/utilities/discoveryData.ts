// Aggregate counts. The home page embeds them at build time.

export interface SummaryCategory {
  slug: string
  label: string
  count: number
}

export interface SummaryGroup {
  slug: string
  label: string
  count: number
  categories: SummaryCategory[]
}

export interface RegistrySummary {
  builtAt: string
  /** Content version of facilities-index.json. */
  indexVersion: string
  totals: {
    facilities: number
    withCoordinates: number
    categories: number
    regions: number
  }
  groups: SummaryGroup[]
  regions: Array<{ region: string; count: number }>
}
