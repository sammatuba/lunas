// Dev/test environment bootstrap — deliberately secret-free.
// Amendment 4 removed every server secret from this app (no database, no
// CMS). Only the public build-time origin default remains.
process.env.NEXT_PUBLIC_SERVER_URL ??= 'http://localhost:3003'

export {}
