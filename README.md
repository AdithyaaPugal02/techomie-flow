# Techomie Flow

Techomie Flow is the business operations app for Techomie Smart Devices. It covers leads and CRM, customers and sites, quotations with PDF export, GST tax invoices, projects, procurement, the item master and product catalog, expenses, attendance, the dealer portal, the technician academy and the knowledge base. It installs as a PWA and keeps working offline.

## Stack

- Next.js 16 (App Router, built with webpack) and React 19
- TypeScript, Drizzle ORM
- Supabase Postgres and Supabase Storage in production, with a local SQLite fallback for development
- html2pdf.js for quotation and invoice PDFs

## Requirements

- Node.js 22.13 or newer
- npm (the repo uses `package-lock.json`)

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in your Supabase values
npm run dev                   # http://localhost:3000
```

The first visit asks you to create the owner (admin) account.

Without Supabase settings, development uses a local SQLite file (`.local-db.sqlite`) and stores uploads in `.local-storage/`. Both are ignored by git and must never be committed.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Production | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Production | Server-side key. Keep it secret and never expose it to the browser |
| `SUPABASE_STORAGE_BUCKET` | No | Storage bucket for uploads (default `techomie-files`) |
| `ALLOW_LOCAL_DB` | No | Set to `1` to allow the SQLite fallback in a production build. Without it, a production server with no Supabase config fails instead of quietly using a throwaway database |
| `LOCAL_DB_PATH` | No | Path of the local SQLite file |
| `ENABLE_DEV_LOGIN` | No | Set to `1` to enable `/api/auth/dev-login` during `npm run dev`. It is always off in production |
| `INSECURE_COOKIES` | No | Set to `1` to allow the session cookie over plain HTTP in a production build (LAN testing only) |

## Database

The app sends SQL to Postgres through the `techomie_exec` function, using the service role key. Apply the migrations in `supabase/migrations/` in order, using the Supabase SQL editor or `supabase db push`. The latest migration fixes parameter handling in `techomie_exec` and turns on row-level security for every table, so the public API keys cannot read business data.

`drizzle/` holds the SQLite schema history used by the local database. Run `npm run db:generate` after changing `db/schema.ts`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build (type errors fail the build) |
| `npm start` | Serve the production build |
| `npm test` | Financial engine and invoice tests |
| `npm run test:attendance` | Attendance tests against the database in `.env.local` |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |

## Deployment

`npm run build` produces a standalone Node server in `.next/standalone`. Serve it over HTTPS with the Supabase variables set. Session cookies are marked `Secure` in production.

## Security notes

- Never commit databases, exports, customer PDFs, cookies or `.env` files. `.gitignore` covers the usual paths.
- Uploaded files are only served to signed-in users, through `/api/uploads/...`.
