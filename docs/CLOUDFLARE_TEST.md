# Parallel Cloudflare test

Use the `rahyar-parallel-test` Worker on the Free plan and a separate hostname. It reuses the existing Supabase project and beta admission checks. Sign in to the parallel origin with the existing administrator account. Its browser session and activation cookie are separate. Shared records remain in Supabase. Offline data and local settings stay with their respective browser origins.

## Local testing

Install the locked dependencies with `npm ci`, then run `npm run build`. Copy the existing public Supabase URL and publishable key into an ignored `.dev.vars` file, using the names in `.env.example`. Run `npm run dev:cloudflare`. The credential with the service-role permission is unnecessary.

## Publish the parallel Worker

1. Run `npx wrangler whoami` and select the authorized Cloudflare account. Store `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as Worker bindings and configure a random 32-byte `RAHYAR_PARALLEL_ADMIN_SECRET` as a Worker secret for administrator sessions. If needed, add the optional server-only `OPENAI_API_KEY` for the assistant. For persistent road-inventory caching, optionally bind a Workers KV namespace as `RAHYAR_URBAN_CACHE`.
2. Build and deploy with `npm run deploy:cloudflare`. If the administrator uses email links or password recovery, include the parallel origin's `/beta.html` callback in the existing Supabase redirect allowlist.
3. Check `/api/health`, sign in with the existing administrator credentials, and confirm private trip reports and truck routing. Test recovery and the Home Screen installation before using this origin on the road. Browser-local data is separate under the test URL.

Both `/api/*` and the existing `/.netlify/functions/*` URLs work in the Worker. The beta gate is checked before routing and before serving the recovery page. The existing Netlify configuration is independent.
