# Contributing to pzz-tracker

Short version: small focused commits, English code and docs, French is fine in
issues and PRs.

## Setup

```bash
bun install
bun run dev          # http://localhost:8787
```

Copy `.env.example` to `.env.local` only if you need one of its secrets - the app
itself needs no key.

## Checks (must pass before a PR)

```bash
bun test              # unit engines
npx astro check       # types (Node: astro2tsx does not run under Bun)
bun run build         # npx cf build -> .cloudflare/output/v1
bunx lat check        # the lat.md knowledge graph
```

## Deployment

`cf` runs on Node, not Bun. The project config lives in `cloudflare.config.ts`
and deploys the `pzz-tracker` Worker plus its `pzz-tracker.bc1pzzfnxl.com`
custom domain:

```bash
npx cf auth login
npx cf deploy --dry-run
npx cf deploy
```

`main` deploys automatically from `.github/workflows/ci.yml` once
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set as repository
secrets. See [ADR 0009](docs/adr/0009-cloudflare-cli.md).

## Conventions

- Commits follow Conventional Commits: `feat:`, `fix:`, `docs:`, `refactor:`,
  `test:`, `chore:`. One focused change per commit.
- TypeScript `strict`; type every public boundary.
- Never hand-roll what the kit already provides (charts, buttons, modals).
- Update the docs in the same change when it alters them: README, GLOSSARY.md,
  `lat.md/`, or an ADR under `docs/adr`.
- Watch-only means watch-only: no private keys, no seeds, no signing. Any input
  that could accept key material must refuse it by name.
- Keep secrets out of commits and history. `.env.local` is gitignored.
- Feeds cover every enabled watched address with bounded concurrency (six at a
  time) and a 90s budget; activity paginates each address's full history with a
  500-page safety cap, and historical tx pages get a 24h edge cache. Keep the
  feeds bounded and cached.
