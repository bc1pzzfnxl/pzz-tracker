# 0009: Deploy with the Cloudflare CLI, not Wrangler

## Context

The Worker was built with `@astrojs/cloudflare` 14 and deployed with
`wrangler deploy`. Both sides moved in December 2026:

- Cloudflare shipped `cf` 1.0 on 8 December and now calls it the recommended
  CLI for every project, new or existing. `wrangler` still works but is on a
  maintenance path.
- `@astrojs/cloudflare` 15 (11 December) drops Wrangler entirely. It reads
  `cloudflare.config.ts`, no longer accepts the adapter's `configPath` option,
  and writes Build Output v1 to `.cloudflare/output/v1/`. Keeping the adapter
  on 14 would have meant keeping a dead CLI to deploy.

Void was considered as a deployment layer. It is built on `cf`, but its Astro
guide still targets the adapter 14 with `configPath` and a generated
`.void-wrangler.jsonc`, both removed in the adapter 15. It also adds a resource
inference model for D1, KV, R2 and AI that this app does not use: the tracker is
a stateless Worker over keyless HTTP feeds.

## Decision

**Deploy with `cf`, configured by `cloudflare.config.ts`.**

- `cloudflare.config.ts` names the Worker, sets the compatibility date and
  declares the custom domain. `worker.entrypoint` stays out: the Astro adapter
  supplies it. It also enables Workers Logs and Traces with query strings
  redacted, so watched addresses and txids in API URLs do not enter logs.
- `cf build` is the production build. It delegates to `astro build` and writes
  Build Output v1, so the deploy directory is `.cloudflare/output/v1/`, not
  `dist/`.
- `cf deploy` (or `cf deploy --prebuilt` after a build) uploads that artifact.
  The first deploy also attaches `pzz-tracker.bc1pzzfnxl.com` and provisions the
  `SESSION` KV namespace and `IMAGES` binding the adapter injects.
- CI builds with `npx cf build`, and a deploy job on `main` runs
  `npx cf deploy --prebuilt` with `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID`.
- `wrangler` leaves the dependency tree. It remains usable as a one-off
  `npx wrangler tail pzz-tracker` because `cf` has no `tail` yet.

## Consequences

- **`cf` runs on Node, never Bun.** Loading `cloudflare.config.ts` under Bun
  fails with "loading is not supported on Bun", so the scripts call `npx cf`
  and never `bunx cf`. Node 22.18+ is required; Bun stays the package manager
  and test runner.
- The build and deploy commands now need Node in CI. `npx astro check` also
  runs on Node: Astro 7.5's `@astrojs/astro2tsx` 0.1.3 does not declare its
  `@emnapi/runtime` peer, and the hoisted 2.0 beta crashes the native bridge.
  The project pins `@emnapi/runtime` 1.11.3 as a direct dev dependency until
  the upstream package narrows the range.
- `wrangler.jsonc` is deleted. The adapter fails the build when a Wrangler
  config exists without `cloudflare.config.ts`, so the two cannot silently
  diverge.
- The custom domain is declarative: a deploy creates the DNS record and
  certificate. A Worker name change would move the domain with it; the name
  must stay `pzz-tracker`.
- The adapter 15 is new. Rollback is one revert: the previous commit still has
  the adapter 14 and `wrangler.jsonc`.
