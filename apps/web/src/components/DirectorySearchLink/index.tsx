import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

type DirectoryFilter = { by: 'category' | 'region'; slug: string }

export function DirectorySearchLink({ filter }: { filter?: DirectoryFilter }) {
  const query = filter ? `?${filter.by}=${encodeURIComponent(filter.slug)}` : ''
  return (
    <Button asChild className="h-auto min-h-11 whitespace-normal py-2" size="lg">
      <a data-requires-js="" href={`/${query}#directory`}>
        {filter ? `Search this ${filter.by}` : 'Search the directory'}
        <ArrowRight aria-hidden="true" />
      </a>
    </Button>
  )
}
