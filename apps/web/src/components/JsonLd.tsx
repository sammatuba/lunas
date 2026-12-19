import React from 'react'
import { type JsonLdObject, serializeJsonLd } from '@/utilities/facilitySeo'

/**
 * Server-rendered schema.org JSON-LD block. The payload is escaped by
 * serializeJsonLd so registry strings can never close the script tag early.
 */
export function JsonLd({ data }: { data: JsonLdObject }): React.JSX.Element {
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: serializeJsonLd(data),
      }}
      type="application/ld+json"
    />
  )
}
