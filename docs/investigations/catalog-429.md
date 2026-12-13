# Catalog 429 investigation

Base: `origin/Juan-valdebenito` at `fffe1db6`, including PRs #5 and #6.

## Cause

The 600 requests / 15 minutes limiter in `backend/src/app.js` counts all API traffic by `req.ip`. Next Link automatic prefetch runs product-detail and dashboard server components before navigation. Each uncached detail fetches prices and dupes (and the catalog ID list when its cache is cold). All server-side requests use the frontend deployment egress IP, so even correct Express proxy trust cannot separate those speculative requests by visitor. Header menu, footer and card links multiply the traffic. CatalogExplorer also repeated the SSR catalog request on hydration, and server rendering ignored filters other than q. Images shared the data budget.

PR #5 added the header segment summaries (four cached searches), extra card links and one batched favorite-price check in SinceLastVisit. The latter is bounded, not per-card; suggestions already debounce 180 ms and abort. No catalog effect loop or automatic catalog error retry was found. PR #6 preserves numerous default-prefetch footer links. The development-only api-proxy is disabled in production; it is not the production catalog transport. Browser requests go directly to Render.

## Reproduction and counts

Built baseline and patched frontend in production mode against a local HTTP recording fixture on port 3000, using a 12-item response captured from the public catalog API. Opened `/dashboard?comparison=all` in Orca browser at 1440 x 1000 and scrolled to footer without clicking a perfume. Header/hourly fetch caches were warm; the requested catalog page and detail calls were cold. The fixture served prices/dupes by requested product ID and did not contact any stores or database. Counts exclude OPTIONS, static assets and external images.

| Backend requests | Before | After |
| --- | ---: | ---: |
| Catalog search (SSR + browser) | 2 | 1 |
| Product prices + dupes, solely from prefetch | 24 | 0 |
| Catalog IDs, solely from detail prefetch | 3 | 0 |
| Season + analytics | 2 | 2 |
| Total | 31 | 3 |

Warm patched views make 2 requests when the SSR catalog response is cached; header cache misses can add 4 cached searches per hour. Pagination adds exactly 1 GET search (plus a CORS preflight). Favorites add one batched request when nonempty. On the live site a separate capture recorded 53 speculative RSC requests from one catalog view. The live site served old catalog markup during this investigation, so local branch measurements are the before/after evidence for PRs #5/#6. A live 429 was not forced or load-tested. Production TRUST_PROXY configuration cannot be read from the repository, so missing proxy trust remains a possible amplifier rather than a verified deployment setting.

## Fix and protection

Disable speculative fetching for catalog cards and shared navigation, reuse the exact SSR request on hydration, and use Next-integrated native history for filters/pagination to avoid duplicate server work. Abort superseded client searches. Retain the 600/15-minute data budget and all stricter auth limits; image traffic has an independent 600/15-minute budget. Render defaults to trusting one nearest proxy hop, with TRUST_PROXY=false as an explicit opt out. Arbitrary leftmost forwarded addresses remain untrusted.

429 responses show friendly Spanish copy, preserve URL filters and require a manual retry after Retry-After. CORS exposes rate-limit headers and the development proxy preserves them. Verified in Orca with an injected 429: retry is disabled for the supplied delay and no automatic retries occur.

## Validation and rollout

Backend: 265 tests pass. Frontend: 41 tests pass, including request-count hydration and rendered navigation prefetch contracts. Typecheck and production build pass. Lint on changed files passes; full lint has the pre-existing react-hooks/set-state-in-effect error in MonitoringSection.tsx:41 (identical to base).

Both frontend and backend deployments are required after merge. No production deployment, merge or environment changes were performed. On Render retain TRUST_PROXY=true (or use the Render-aware default); do not blindly trust every forwarded hop.
