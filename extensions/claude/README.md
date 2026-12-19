# Claude Connectors Directory Submission — Lunas

Submit at `https://claude.ai/directory/manage` using a paid Claude plan (Pro, Max, Team, or Enterprise).

## Technical compliance checklist

- **Transport**: Streamable HTTP (`POST https://lunas.sammatuba.com/mcp`), TLS via Cloudflare on `lunas.sammatuba.com`.
- **Auth**: Public read-only registry data (no user accounts or OAuth scopes required).
- **Tool annotations**: All 5 tools declare `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`.
- **Token frugality**: Strictly 5 focused read-only tools (`search_facilities`, `get_facility`, `find_facilities_near`, `list_categories`, `registry_summary`) with default page size `10` (max `50`).
- **Policy URLs**:
  - Homepage: `https://lunas.sammatuba.com`
  - Documentation: `https://lunas.sammatuba.com/mcp-server`
  - Provenance: `https://lunas.sammatuba.com/about`
  - Privacy Policy: `https://lunas.sammatuba.com/privacy`
  - Terms of Service: `https://lunas.sammatuba.com/terms`

## Reviewer test prompts

1. "Search Lunas for animal bite centers in Makati."
2. "Find the closest hospitals within 5 km of 14.5995, 120.9842."
3. "List available PhilHealth facility categories in Lunas and show registry provenance."
