---
name: nextjs
description: >-
  Next.js 16 App Router development guide for this repository (React 19,
  Tailwind CSS v4, TypeScript, Bun, and Webpack). Use when creating or editing
  Next.js pages, layouts, Route Handlers, metadata/OG image routes, Server or
  Client Components, caching, or next.config.ts.
---

# Next.js 16 App Router Skill (Treefrog)

## Stack & Repo Conventions

- **Framework:** Next.js `16.4.6` (App Router in `src/app/`) with React `19` and TypeScript.
- **Bundler:** Uses `--webpack` (`bun run dev` / `bun run build`) — do not switch to Turbopack without verifying Solana Wallet Adapter compatibility.
- **Package manager:** `bun` (`bun.lock`).
- **Styling:** Tailwind CSS v4 (`@tailwindcss/postcss`). Keep `src/app/globals.css` as an `@import`-only entry point and place domain CSS modules under `src/app/styles/`.
- **Images:** `images.unoptimized: true` in `next.config.ts`.
- **Modularity:** Target ≤ 300 lines per file and split before exceeding 400 lines (see `AGENTS.md`).

## Always Verify Next.js 16 APIs Locally

Next.js 16 has breaking changes from older versions. Before using unfamiliar or version-sensitive APIs, read the bundled docs shipped inside `node_modules/next/dist/docs/01-app/`:

- **Getting started:** `node_modules/next/dist/docs/01-app/01-getting-started/`
- **Guides (caching, auth, testing, upgrading):** `node_modules/next/dist/docs/01-app/02-guides/`
- **Directives (`'use client'`, `'use server'`, `'use cache'`):** `node_modules/next/dist/docs/01-app/03-api-reference/01-directives/`
- **File conventions (`page`, `layout`, `route`, `proxy`, metadata):** `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/`
- **Functions (`cookies`, `headers`, `draftMode`, `revalidateTag`, etc.):** `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/`
- **Config (`next.config.ts`):** `node_modules/next/dist/docs/01-app/03-api-reference/05-config/`

### Key Next.js 16 Invariants

1. **Async Request APIs:** `params`, `searchParams`, `cookies()`, `headers()`, and `draftMode()` are asynchronous — always `await` them in Pages, Layouts, Route Handlers, and `generateMetadata`.
2. **Server Components by Default:** Keep `src/app/**/page.tsx` and `layout.tsx` as Server Components; push `'use client'` down to dedicated interactive leaf components (`*Client.tsx`, providers, modals/drawers).
3. **Explicit Caching:** `fetch` requests and `GET` Route Handlers are not cached by default. Opt in intentionally (e.g., Upstash Redis in `src/lib/` or documented Next.js caching primitives).
4. **Route Handlers (`src/app/api/**/route.ts`):** Validate inputs with `zod` (v4), return structured `NextResponse.json(...)` with explicit HTTP status codes, and avoid leaking internal errors or secrets.
5. **Metadata & Social Assets:** Define `metadata` / `viewport` in `layout.tsx` or `generateMetadata`, and keep dynamic image routes (`opengraph-image.tsx`, `twitter-image.tsx`, `apple-icon.tsx`) lightweight and deterministic.
6. **Client/Server Boundaries:** Never import server-only secrets, Redis clients, or Node-only APIs into `'use client'` modules. Only `NEXT_PUBLIC_*` env vars are safe in client code.

## Verification Checklist

Run after Next.js route, component, config, or stylesheet changes:

1. `bun run typecheck` — verify TypeScript types (`tsc --noEmit`)
2. `bun run lint` — run ESLint (`eslint-config-next`)
3. `bun test` — run unit and component tests
4. `bun run build` — verify full production build (`next build --webpack`), static generation, and CSS bundling
