# Claude Connectors Directory Submission — Lunas

Submit at `https://claude.ai/directory/manage` using a paid Claude plan (Pro, Max, Team, or Enterprise).

## Technical compliance checklist

- **Transport**: Streamable HTTP (`POST https://lunas.sammatuba.com/mcp`), TLS via Cloudflare on `lunas.sammatuba.com`.
- **Auth**: Public read-only registry data (no user accounts or OAuth scopes required).
- **Tool annotations**: All 6 tools declare `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`.
- **Token frugality**: Strictly 6 focused read-only tools (`search_facilities`, `get_facility`, `find_facilities_near`, `list_categories`, `get_care_guide`, `registry_summary`) with default page size `10` (max `20`).
- **Policy URLs**:
  - Homepage: `https://lunas.sammatuba.com`
  - Documentation: `https://lunas.sammatuba.com/mcp-server`
  - Provenance: `https://lunas.sammatuba.com/about`
  - Privacy Policy: `https://lunas.sammatuba.com/privacy`
  - Terms of Service: `https://lunas.sammatuba.com/terms`

## Reviewer test prompts

1. "Search Lunas for animal bite centers in Makati."
2. "Find the closest hospitals within 5 km of 14.5995, 120.9842."
3. "Nakagat ako ng aso. Ano ang gagawin ko, at magkano ang bakuna?"
4. "My father has chest pain. Which hospital in Tagum City can take him?" (the answer starts with 911)
5. "Is Cebu City Medical Center open now?" (Lunas records no opening hours, so the answer is a phone number)
6. "List available PhilHealth facility categories in Lunas and show registry provenance."
