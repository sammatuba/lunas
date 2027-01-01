# ChatGPT App Directory Submission — Lunas

## Prerequisites

1. Deploy `lunas-web`, `lunas-mcp`, and `lunas-og` to `https://lunas.sammatuba.com`.
2. Complete individual or business identity verification in the OpenAI Platform Dashboard (`platform.openai.com`).
3. If OpenAI issues a domain verification challenge token, place it at `apps/web/public/.well-known/openai-apps-challenge` and redeploy `lunas-web`.
4. Verify live endpoints before submitting:
   - `https://lunas.sammatuba.com/mcp` (POST JSON-RPC `initialize` + `tools/list`)
   - `https://lunas.sammatuba.com/.well-known/mcp/server-card.json`
   - `https://lunas.sammatuba.com/privacy`
   - `https://lunas.sammatuba.com/terms`

## Reviewer notes (public, read-only)

- No login or test account is required; all 6 tools are strictly read-only (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`) over public Philippine DOH NHFR and PhilHealth registry data and sourced benefit guides.
- Suggested reviewer test prompts:
  1. "Find animal bite treatment centers in Quezon City using Lunas."
  2. "What PhilHealth dialysis categories exist in Lunas, and list 5 dialysis centers in Cebu."
  3. "Find hospitals within 10 km of Manila (14.5995, 120.9842)."
  4. "I cannot afford my maintenance medicine. What does PhilHealth cover, and what do I bring?"
  5. "Nakagat ako ng aso sa Cebu. Saan ako pupunta?"
  6. "Show the data sources and build date backing Lunas."

## Packaging

Zip `plugin.json` and `mcp.json` from this folder when uploading a draft in the OpenAI Apps submission portal.
