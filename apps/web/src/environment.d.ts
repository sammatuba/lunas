declare global {
  namespace NodeJS {
    interface ProcessEnv {
      /** Public origin of the deployment, baked at build time (NOT a secret). */
      NEXT_PUBLIC_SERVER_URL: string
      /** Build-time directory holding the committed registry artifacts. */
      MAP_ARTIFACTS_DIR?: string
      /** Basemap archive URL (R2 range-proxy route on Cloudflare). */
      NEXT_PUBLIC_BASEMAP_URL?: string
    }
  }
}

// If this file has no import/export statements (i.e. is a script)
// convert it into a module by adding an empty export statement.
export {}
