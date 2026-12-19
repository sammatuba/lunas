import type { Metadata } from 'next'
import { getServerSideURL } from './getURL'

const defaultOpenGraph: Metadata['openGraph'] = {
  type: 'website',
  description:
    'Lunas — verified Philippine health facility directory mirroring official DOH NHFR and PhilHealth records.',
  images: [
    {
      url: `${getServerSideURL()}/og.png`,
    },
  ],
  siteName: 'Lunas',
  title: 'Lunas',
}

export const mergeOpenGraph = (og?: Metadata['openGraph']): Metadata['openGraph'] => {
  return {
    ...defaultOpenGraph,
    ...og,
    images: og?.images ? og.images : defaultOpenGraph.images,
  }
}
