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

## Follow-up: authenticated frontend identity

Removing prefetch alone does not solve the shared SSR egress bucket: legitimate traffic from many visitors can still exceed 600 requests in 15 minutes. Next now attaches `X-Internal-Token` exclusively during server execution. Render verifies its SHA-256 digest using `timingSafeEqual` before accepting any `X-Internal-Client-IP`. Missing, incorrect, short or unset credentials use the unchanged public IP budget and cannot rotate buckets using forged internal headers. The credential does not grant access to protected endpoints or relax authentication limits.

Dashboard and perfume-detail SSR forward Netlify’s platform-provided `x-nf-client-connection-ip` as a single validated IP; arbitrary `X-Forwarded-For` lists and incoming internal headers are never copied. The session proxy also generates its own trusted headers. Netlify deployment detection is required before forwarding a visitor IP. Other server-side fetches, static generation, revalidation and requests without a valid platform IP use a separate bounded frontend-server budget of 20,000 requests / 15 minutes. Authenticated visitors each retain their own 600 / 15-minute bucket, independent from both the server budget and ordinary browser traffic.

Platform header reference: [Netlify connecting-IP header](https://answers.netlify.com/t/upcoming-change-stripping-exposed-netlify-headers-from-function-and-proxy-requests/52665). The platform IP may represent an upstream proxy when another CDN fronts Netlify; no unverified CDN forwarding header is trusted.

Deployment variable names (no values):

- `API_INTERNAL_TOKEN`: required on **both Netlify and Render**, with the same strong secret of at least 32 characters; set Netlify Builds and Functions scopes for SSR, build-time fetches and runtime execution. Never prefix this variable with NEXT_PUBLIC or place it in next.config env. Missing/mismatched configuration fails closed to the public limiter.
- `NETLIFY`: supplied by Netlify; permits trusting its connecting-IP header.

No secret or deployment setting was changed by this PR. Both deployments and the shared environment configuration are required for the isolation to take effect. Tests cover valid-token per-visitor isolation (IPv4 and IPv6), bounded background quota, invalid/missing/unconfigured credentials, frontend server-only credential attachment, redirect refusal and rejection of arbitrary forwarding headers.

Follow-up validation: 267 backend tests and 43 frontend tests pass; production build and typecheck pass. Changed-file lint passes and full lint retains only the pre-existing MonitoringSection.tsx:41 error. A build with a non-secret sentinel confirmed it is absent from browser chunks and public HTML/RSC output.
