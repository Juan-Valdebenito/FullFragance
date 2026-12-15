# Deploying the frontend to Cloudflare Workers

The frontend is a server-rendered Next.js app (SSR, ISR with `revalidate = 3600`,
route handlers under `/session-api`). It runs on Cloudflare Workers through the
OpenNext adapter (`@opennextjs/cloudflare`). Static hosting such as Cloudflare
Pages in static mode or GitHub Pages will not work.

## Files

| File | Purpose |
| --- | --- |
| `wrangler.jsonc` | Worker name, compatibility flags, R2 cache bucket, `DEPLOY_PLATFORM` var |
| `open-next.config.ts` | ISR cache in R2, background revalidation with the in-memory queue |
| `.dev.vars.example` | Runtime secrets for local `npm run preview` (copy to `.dev.vars`) |

Two compatibility flags matter:

- `nodejs_compat` is required by Next.js.
- `fetch_redirect_error` is required because server fetches carrying
  `X-Internal-Token` use `redirect: "error"` so the token is never sent to a
  redirect target. Without this flag Workers throws `Invalid redirect value`
  and every page that talks to the API returns 500.

## One-time setup

1. Create a Cloudflare account and enable R2 (free tier: 10 GB, 1M writes and
   10M reads per month; Cloudflare asks for a payment method to enable it).
2. Create the cache bucket:
   `npx wrangler r2 bucket create fullfragance-frontend-opennext-cache`
3. In the dashboard, go to Workers & Pages, Create, Import a repository, and
   pick this GitHub repo.
   - Root directory: `frontend`
   - Build command: `npx opennextjs-cloudflare build`
   - Deploy command: `npx opennextjs-cloudflare deploy`
   - Production branch: the branch you deploy from.
4. Build variables (Settings, Build, Variables). `NEXT_PUBLIC_*` values are
   inlined at build time, so they must be set here, not only as runtime vars:
   - `NEXT_PUBLIC_API_URL=https://fullfragance-backend.onrender.com/api`
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
   - Optional: `NEXT_PUBLIC_ACCOUNTS_ENABLED`, `NEXT_PUBLIC_ADSENSE_ID`,
     `NEXT_PUBLIC_AD_SLOT_*`
5. Runtime secret (same value as on Render):
   `npx wrangler secret put API_INTERNAL_TOKEN`
6. On Render, add the new origin to `FRONTEND_ORIGINS` (comma-separated), for
   example `https://fullfragance-frontend.<account>.workers.dev`. The custom
   domain `https://fullfragance.cl` should already be there.
7. Once the `workers.dev` URL works, attach the custom domain under the
   Worker's Settings, Domains & Routes, and add `www.fullfragance.cl` too
   (`next.config.ts` redirects it to the apex). This requires the domain's DNS
   to be on Cloudflare.

## Local check

```sh
cp .dev.vars.example .dev.vars   # fill API_INTERNAL_TOKEN
NEXT_PUBLIC_API_URL=https://fullfragance-backend.onrender.com/api npm run preview
```

## Limits to watch

- Free plan: 100,000 requests per day. When exceeded, requests fail until the
  daily reset instead of suspending the site for the month. Workers Paid is
  5 USD per month for 10 million requests.
- Free plan Worker size limit is 3 MiB gzip. The build measured 2.18 MiB on
  2026-12-15; `npx wrangler deploy --dry-run` prints the current size.
