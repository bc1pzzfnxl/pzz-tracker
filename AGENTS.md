# AGENTS.md

Repository-level guidance for agents. It adds to the global `AGENTS.md`.

- This repo uses the tools set up by `pzz init`: portless and lat.md.
- env.style is skipped until it officially supports Astro; add it manually after testing the Vite plugin.
- When `docs/agents/` exists, it configures the issue tracker and domain docs.
- Run the project's checks before finishing.

## Agent skills

### Issue tracker

Issues live as markdown files under `.scratch/<feature>/issues/`, with a backlog table per feature. `.scratch/` is local-only and gitignored, so it never ships with the public repo. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

%% lat:begin %%
# Before starting work

Use Lat's knowledge graph to ground each task before changing code.

- Run `lat search` to find sections relevant to your task. Read them to understand the design intent before writing code.

# Post-task checklist (REQUIRED — do not skip)

After EVERY task, before responding to the user:

- [ ] Update `lat.md/` if you added or changed meaningful implemented functionality, architecture, tests, or behavior. Keep it a focused snapshot of the current implemented state, not a journal/changelog. Plans may be drafted in `lat.md/` alongside implementation, with the intent that by commit time they describe what was implemented. Otherwise, keep proposals, hypothetical designs, and future work outside `lat.md/` unless the user explicitly requests them there.
- [ ] Run `lat check` — all validations must pass
- [ ] Do not skip these steps. Do not consider your task done until both are complete.

---

# What is lat.md?

Lat.md is the project's structured knowledge graph for architecture, design decisions, behavior, and tests.

The graph lives in `lat.md/` as cross-linked Markdown describing **what** the project does and **why**. Use it to ground work in actual architecture, and keep it a focused snapshot of the current implemented state rather than a journal or changelog.

Project-specific lat documentation belongs in `lat.md/`. Do not modify this generated instruction file or a generated `lat-md` `SKILL.md` to record project guidance: both are owned by lat tooling and may be replaced by a later `lat init`.

# Commands

Use these commands to navigate and validate the project knowledge graph.

```bash
lat locate "Section Name"      # find a section by name (exact, fuzzy)
lat refs "file#Section"        # find what references a section
lat search "natural language"  # semantic search across all sections
lat external show <handle>      # inspect a pinned external source before cloning it
lat check                      # run full graph and documentation validation
```

Run `lat --help` when in doubt about available commands or options.

If `lat search` fails because no API key is configured, explain to the user that semantic search requires a key provided via `LAT_LLM_KEY` (direct value), `LAT_LLM_KEY_FILE` (path to key file), or `LAT_LLM_KEY_HELPER` (command that prints the key). Supported key prefixes: `sk-...` (OpenAI) or `vck_...` (Vercel). If the user doesn't want to set it up, use `lat locate` for direct lookups instead.

# Syntax primer

Lat uses stable section ids, wiki links, source links, and code references to connect documentation with implementation.

- **Section ids**: `lat.md/path/to/file#Heading#SubHeading` — full form uses project-root-relative path (e.g. `lat.md/tests/search#RAG Replay Tests`). Short form uses bare file name when unique (e.g. `search#RAG Replay Tests`, `cli#search#Indexing`).
- **Wiki links**: `[[target]]` or `[[target|alias]]` — cross-references between sections. Can also reference repository paths or source code: `[[schema.sql]]`, `[[src/components]]`, `[[src/foo.ts#myFunction]]`.
- **Link specificity**: When documenting implemented behavior, prefer the narrowest relevant source-symbol link over a whole-file link. Use whole-file or directory links when discussing the module or resource as a whole, or when no supported symbol represents the target. If prose names a symbol, link that symbol directly.
- **Repository path links**: Wiki links without a `#` fragment may target any existing file or directory inside the project. Unsupported formats validate but cannot be opened by Lat; fragments require a `lat.md/` section or supported source file.
- **Source code links**: Wiki links in `lat.md/` files can reference functions, classes, constants, and methods in supported source files. Use the full path: `[[src/config.ts#getConfigDir]]`, `[[src/server.ts#App#listen]]` (class method), `[[lib/utils.py#parse_args]]`, `[[src/lib.rs#Greeter#greet]]` (Rust impl method), `[[src/app.go#Greeter#Greet]]` (Go method), `[[src/app.h#Greeter]]` (C struct). When prose names an implementation symbol or a behavior governed by one, link the symbol instead of using a bare code span or copying its literal value. Prefer `[[src/config.ts#DEFAULT_TIMEOUT]]` (or an aliased form) over a bare identifier or copied value. `lat check` validates these exist.
- **Code refs**: `// @lat: [[section-id]]` (JS/TS/Rust/Go/C/PHP) or `# @lat: [[section-id]]` (Python/PHP) — ties source code to concepts

# Diagrams

Default to prose. Reserve Mermaid diagrams for concepts involving more than seven interacting subjects (such as components, states, or stages) with complex sequencing, branching, or dependencies that prose alone makes hard to follow.

The subject count alone does not justify a diagram; omit diagrams for simple sequences or relationships that a short paragraph or list explains clearly. A diagram should give users and later agents an overview of the interactions.

Keep each diagram focused on one process, use readable labels, and explain the important decisions in surrounding prose with precise source-symbol links. Prefer a small overview or several focused diagrams over one dense diagram. Use fenced `mermaid` blocks and run `lat check` to validate syntax and readability.

# Test specs

Key tests can be described as sections in `lat.md/` files (e.g. `tests.md`). Add frontmatter to require that every leaf section is referenced by a `// @lat:` or `# @lat:` comment in test code:

```markdown
---
lat:
  require-code-mention: true
---
# Tests

Authentication and authorization test specifications.

## User login

Verify credential validation and error handling for the login endpoint.

### Rejects expired tokens
Tokens past their expiry timestamp are rejected with 401, even if otherwise valid.

### Handles missing password
Login request without a password field returns 400 with a descriptive error.
```

Every section MUST have a description — at least one sentence explaining what the test verifies and why. Empty sections with just a heading are not acceptable. (This is a specific case of the general leading paragraph rule below.)

Each test in code should reference its spec with exactly one comment placed next to the relevant test — not at the top of the file:

```python
# @lat: [[tests#User login#Rejects expired tokens]]
def test_rejects_expired_tokens():
    ...

# @lat: [[tests#User login#Handles missing password]]
def test_handles_missing_password():
    ...
```

Do not duplicate refs. One `@lat:` comment per spec section, placed at the test that covers it. `lat check` will flag any spec section not covered by a code reference, and any code reference pointing to a nonexistent section.

# Section structure

Concise opening paragraphs give every section a stable overview for validation and discovery.

Every section in `lat.md/` **must** have a leading paragraph — at least one sentence immediately after the heading, before any child headings or other block content. The first paragraph must be ≤250 characters (excluding `[[wiki link]]` content). This paragraph serves as the section's overview and is used in search results, command output, and RAG context — keeping it concise guarantees the section's essence is always captured.

```markdown
# Good Section

Brief overview of what this section documents and why it matters.

More detail can go in subsequent paragraphs, code blocks, or lists.

## Child heading

Details about this child topic.
```

```markdown
# Bad Section

## Child heading

Details about this child topic.
```

The second example is invalid because `Bad Section` has no leading paragraph. `lat check` validates this rule and reports errors for missing or overly long leading paragraphs.
%% lat:end %%

## Wish programming
- For a performance, reliability, deletion, or quality goal, use `/wish <rough ask>`, `$wish <rough ask>`, or `wish: <rough ask>` (skill: `.agents/skills/wish/SKILL.md`). It measures first, shows a wish card, respects `.wish.json`, and waits for Accept before changing code.
- Once a wish is accepted, everything under `bench/` and `tests/locked/` is **read-only for agents**. Never edit, delete, rename or skip those files. Only a human may change them, by adding `wish-lock: approved` to the commit message or PR.
- Never make a number pass by special-casing test inputs, shrinking the workload, or weakening a check. If the proof looks wrong, stop and report it.

<!-- pzz:begin v1 -->
## pzz toolbox (managed block)

This block is generated by pzz; do not edit it between the markers. Refresh it with `bun run pzz:init`.

- Add/bootstrap: `bunx @bc1pzzfnxl/pzz init`
- Preview: `bun run pzz:init --dry-run`; refresh: `bun run pzz:init`
- Update pzz and reapply: `bun run pzz:update`
- Routing: match the task to a trigger below and load that skill file before acting; do not hand-roll what a skill covers.

| Triggers | Skill | Command / rule |
| --- | --- | --- |
| Add/update pzz, bootstrap toolbox, refresh AGENTS.md | `.agents/skills/pzz-init/SKILL.md` | `bunx @bc1pzzfnxl/pzz init`, `bun run pzz:init`, `bun run pzz:update` |
| Dev server, local dev URL, browser smoke test, proxy, port conflicts | `.agents/skills/pzz-portless/SKILL.md` | `bun run dev:portless`, `bun run dev:test` |
| Architecture, domain context, `lat.md/`, `lat search`/`check` | `.agents/skills/pzz-lat/SKILL.md` | `bun run lat:check` |
| ASCII/Unicode diagram, charts, wireframes, flows, roadmaps, decks, reports | `.agents/skills/pzz-glyph-kit/SKILL.md` | `node .agents/skills/pzz-glyph-kit/scripts/glyph-kit.mjs render <spec.json>` |
| Environment-tinted favicons, favicon not tinted, `envStyle()` | `.agents/skills/pzz-env-style/SKILL.md` | `envStyle()` / `withEnvStyles()` |
| End-to-end audit/verification with Tear and TLA, test and model-check a module or concurrent system, run both sequentially | `.agents/skills/pzz-audit/SKILL.md` | `pzz-tear` then `pzz-tla`, never in parallel |
| Property or model-based tests, flaky tests, concurrency/race bugs, parsers, data structures | `.agents/skills/pzz-tear/SKILL.md` | `bun test`, `tear test` |
| Prove/model-check, invariants, race conditions, deadlocks, liveness, TLA+ | `.agents/skills/pzz-tla/SKILL.md` | `npx tla <model> -noTE` |
| Lint, format, typecheck, Oxlint/Oxfmt/tsrs, Vite+, `vp check`, `vp pack`, library bundle/dts, Vitest | `.agents/skills/pzz-vite-plus/SKILL.md` | `vp check`, `vp pack` |
| Wish goal: Make faster/smaller/simpler, optimize, slow, performance, reliability, deletion or quality goals, `/wish`, `wish:` | `.agents/skills/pzz-wish/SKILL.md` | `/wish <goal>` |

Rules:

- For measurable speed/size/reliability/quality goals, load `pzz-wish` and measure before changing code.
- Read relevant `lat.md/` sections before changing code and keep them current; run `bun run lat:check` after edits.
- Locked proof files under `bench/` and `tests/locked/` are read-only for agents unless a human adds `wish-lock: approved`.
- Run Tear and TLA sequentially in `pzz-audit`; never run both at once and keep a clean tree between phases.
- Report TLA-ts violations with numbered steps and ask before changing code.
- Glyph-kit figures use real, sourced data; never invent numbers, and mark illustrative sketches with an "Illustrative" source.
- `pzz init` only adds missing files and never overwrites user work. Run the project's checks before finishing.
<!-- pzz:end v1 -->
