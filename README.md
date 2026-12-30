# Ever So Hexy

An experimental collaborative hexagon art project by Josh Harrington and Sam Lester, rebuilt as a modern full-stack TypeScript application on **Next.js App Router**, **React 19**, **Tailwind CSS v4**, **Drizzle ORM**, and **PostgreSQL (Neon)**.

## Local Development

1. **Start PostgreSQL 16**:
   ```bash
   docker compose up -d
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env.local
   ```
   Fill in a random 32+ character `SESSION_SECRET`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD`.

3. **Install dependencies, migrate, and seed**:
   ```bash
   pnpm install
   pnpm db:migrate
   pnpm db:seed
   ```

4. **Start the dev server**:
   ```bash
   pnpm dev
   ```
   Open [http://localhost:3000](http://localhost:3000) to browse the canvas, [http://localhost:3000/new](http://localhost:3000/new) to draw a hexagon (mouse, touch, or stylus), and [http://localhost:3000/admin](http://localhost:3000/admin) for moderation.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start Next.js development server |
| `pnpm build` | Build production bundle (build-time safe without `DATABASE_URL`) |
| `pnpm build:vercel` | Run Drizzle migrations (if DB URL is set) and build for Vercel |
| `pnpm typecheck` | Run TypeScript compiler checks (`tsc --noEmit`) |
| `pnpm lint` | Run ESLint with Next.js Core Web Vitals & TypeScript rules |
| `pnpm test` | Run Vitest unit and API security tests |
| `pnpm db:generate` | Generate Drizzle SQL migrations under `drizzle/` |
| `pnpm db:migrate` | Apply Drizzle migrations to `DATABASE_URL` |
| `pnpm db:push` | Push schema directly during rapid local iteration |
| `pnpm db:seed` | Insert 6 sample hexagons (skips if DB is non-empty) |
| `pnpm db:cleanup-drafts` | Delete stale drafts older than 24 hours |

## Deploying on Vercel + Neon

1. Connect a **Neon Postgres** database from the Vercel Marketplace (provides `DATABASE_URL`).
2. Set the following environment variables in Vercel:
   - `SESSION_SECRET` (random 32+ char string)
   - `ADMIN_USERNAME`
   - `ADMIN_PASSWORD`
   - `NEXT_PUBLIC_GTM_ID` (optional — Google Tag Manager is omitted when unset)
3. `vercel.json` runs `pnpm build:vercel`, which automatically executes `drizzle-kit migrate` during deployment using `DATABASE_URL_UNPOOLED` (falling back to `DATABASE_URL`, and skipping when neither is set).
4. `vercel.json` declares a daily **Vercel Schedule** (`cleanup-stale-drafts`, `0 3 * * *` UTC) targeting the private function at `src/app/api/schedules/cleanup-drafts/route.ts` to clean up abandoned drafts older than 24 hours.
5. Geolocation uses Vercel's built-in `x-vercel-ip-country` header — no external IP lookup API or visitor IP storage is required.
