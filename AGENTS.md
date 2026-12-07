<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## File Size & Modularity

- **Keep source files concise:** target **≤ 300 lines** per file and split before exceeding **400 lines** (excluding lockfiles, generated files, and large static fixtures).
- **Split by single responsibility:**
  - **Styles:** Keep `src/app/globals.css` as an `@import`-only entry point; place themed/domain styles in focused files under `src/app/styles/` and preserve cascade order.
  - **Components:** Extract subcomponents, helpers, and custom hooks into dedicated files when a component grows beyond a single view/concern.
  - **Logic (`src/lib/`):** Group pure utilities, types, and API adapters into small, cohesive modules.
- **Boy Scout rule:** When adding new code to a file already approaching or over 400 lines, extract a cohesive module rather than growing the file further.

## Next.js Implementation Rules

- **Use the project Next.js skill:** Before implementing or modifying pages, layouts, Route Handlers, metadata/OG routes, Server/Client Components, caching, or `next.config.ts`, read and follow `.agents/skills/nextjs/SKILL.md` (and verify version-exact APIs in `node_modules/next/dist/docs/01-app/`).
- **Server Components by default:** Keep `src/app/**/page.tsx` and `layout.tsx` as Server Components; restrict `'use client'` to interactive leaf components, providers, and modals/drawers.
- **Async Next.js 16 APIs:** Always `await` `params`, `searchParams`, `cookies()`, `headers()`, and `draftMode()`.
- **Route Handlers & boundaries:** Validate `src/app/api/**/route.ts` inputs with `zod`, return explicit HTTP status codes, and never import server-only secrets/clients into `'use client'` modules.
- **Bundler & verification:** Keep the `--webpack` scripts in `package.json` and run `bun run typecheck`, `bun run lint`, `bun test`, and `bun run build` before marking Next.js changes complete.
