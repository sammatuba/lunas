import React from 'react'

import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <div className="container py-28">
      <h1 className="mb-2 text-5xl font-semibold tracking-tight">404</h1>
      <p className="mb-6 max-w-prose text-muted-foreground">This page could not be found.</p>
      <Button asChild variant="default">
        {/* Internal navigation is plain anchors: the site is a prerendered
            multi-page document set (Amendment 4) — no client router, no RSC
            payload fetches. */}
        <a href="/">Go home</a>
      </Button>
    </div>
  )
}
