# Repository guide

The original `backend/` folder is the active workspace; switch branches here unless another checkout is explicitly requested. The separate `backend-dev` worktree has been retired.

This is a Next.js App Router site centered on one persistent Three.js experience that moves from a globe to Manhattan or San Diego and then to neighborhood and landmark views.

The server-side portfolio guide uses the official `openai` and `@pinecone-database/pinecone` packages with the OpenAI Responses API. It answers authoritative base facts directly and invokes a private, server-executed Pinecone hybrid-retrieval tool only for personal questions that require additional knowledge. Agent code lives under `src/agent/`, and its public boundary is `src/app/api/agent/`.

The guide sends its completed reply to the Railway rewriter in `services/style-rewriter/`. The existing caption formatter formats the returned text.

- Read `AGENTS.md` before making changes and `milestone/current.md` at session startup. `AGENTS.md` defines the default orchestrator workflow with delegated planning, scoped coding workers, independent evaluation, and integration. `.codex/config.toml` enables subagents, and `.codex/agents/` contains reusable role configurations. `AGENTS.md` also defines the canonical Google-Doc-to-temporary-corpus-to-Pinecone workflow and metadata contract for adding RAG knowledge safely.
- `.codex/skills/pinecone-memory/` packages that memory workflow as a reusable repository skill with destructive-target confirmation and live retrieval verification gates.
- Read the installed Next.js guide under `node_modules/next/dist/docs/` before changing framework code.
- `next.config.ts` configures the shared Markdown-to-string loader for both Turbopack and webpack and assigns immutable caching to versioned runtime animation GLBs. For a temporary tunnel preview, start development with `NEXT_DEV_ALLOWED_ORIGIN=<exact-tunnel-hostname> npm run dev -- --hostname 127.0.0.1`; use only the hostname, without a scheme, path, or wildcard. This enables that host's development assets and hot reload. When unset, no additional development origins are allowed; no tunnel hostname is stored in the config.
- Run targeted checks while iterating. Run the full production build before committing.
- Authored JavaScript and TypeScript files are protected by ESLint's `max-lines` rule; generated source is excluded.
- `tsconfig.json` and `eslint.config.mjs` exclude ignored `data/work/` and `data/raw/` sources from application checks. The local upstream Map3D checkout lives at `data/work/map3d/`; it is used to generate San Diego assets and is never bundled or committed.
- Do not edit generated map data or web exports when an authoring source or build script exists.
- The FaceTime shell uses a lightweight native CSS backdrop blur; avoid reintroducing full-surface SVG displacement filters without memory and transition profiling.
- The live avatar idle is `public/animations/idle.glb`; its manually approved face is embedded and Head-locked in the GLB rather than synthesized by the browser.
- `package.json` and `package-lock.json` include the VRM runtime plus the official OpenAI and Pinecone server SDKs; `package.json` also exposes the temporary-corpus build and explicitly confirmed replacement-ingestion commands. `npm run data:san-diego` regenerates the Torrey Highlands scene from the tracked geographic snapshot and pinned ignored Map3D checkout; append `-- --refresh` to refresh its public OSM source. After geography or campus details change, `npm run data:san-diego:population` regenerates validated San Diego people and ordinary-car placement. `npm run data:san-diego-region` regenerates the wider coastal/canyon region and should run after original-model changes. Its separate `data:san-diego:people` and `data:san-diego:cars` scripts keep car spawning independent of New York's taxi fleet. `npm run data:manhattan-overview` derives the compact merged Manhattan overview and browser-only landmark details without rewriting full city tiles or offline footprints. `npm run data:san-diego-overview` derives the noninteractive whole-city proxy from both full-detail San Diego GLBs.
- `TODO.md` tracks deferred project work, including the future view-aware ambient sound and background-music system and plane-based travel between geographic locations.

## Direct subfolders

- `.codex/` contains project agent configuration, specialist roles, and project skills.
- `assets/` contains editable authoring sources.
- `data/` holds ignored downloads, checkouts, intermediates, and recovery archives.
- `docs/` contains longer technical contracts and workflows.
- `milestone/` holds the current project state and append-only session history.
- `public/` contains browser-served models, data, animation, audio, and reference assets.
- `scripts/` contains repeatable data conversion and asset authoring utilities.
- `services/` contains server applications deployed separately from the Next.js site.
- `src/` contains the Next.js application, conversational agent, styles, and runtime scenes.
- `node_modules/`, `.next/`, and `.git/` are local dependency, build, and version-control directories rather than authored project sources.

## Direct files

- `AGENTS.md` defines project work, documentation, data, and asset rules.
- `.gitignore` excludes generated build products, local environment files, downloads, and working checkouts.
- `.env.example` documents required environment variable names; local `.env` files supply ignored credentials and settings.
- `eslint.config.mjs` configures code-quality checks and excludes ignored third-party working sources.
- `next-env.d.ts` is Next.js's generated ambient type entry point.
- `package-lock.json` pins npm dependency resolution.
- `tsconfig.tsbuildinfo` is the TypeScript incremental cache.
- `info.md` is this repository guide.

- `notes.md` records dated project notes, including the public Fetch identity file hosted during testing.
