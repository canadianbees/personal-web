# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Structure

This monorepo contains three top-level areas:

- **`my-personal-website/`** — Next.js / React frontend, deployed to Netlify
- **`event-wall-api/`** — FastAPI (Python) backend for the event photo/video wall, deployed to Cloud Run
- **`infra/`** — Supabase SQL schema (`event-wall-schema.sql`)

---

## my-personal-website

### Commands

All commands run from `my-personal-website/`:

```bash
npm run dev       # Next.js dev server + next-video sync watcher (two processes)
npm run build     # Production build
npm run lint      # ESLint
```

### Architecture

**Framework:** Next.js App Router with TypeScript and Tailwind CSS v4.

**Key directories:**
- `app/api/` — Next.js API routes (see below)
- `app/event/[slug]/` — Public event pages: gallery (`/`), live mosaic wall (`/wall`), uploader (`/upload?token=…`)
- `app/admin/` — Admin dashboard (auth-gated)
- `app/events/` — Auth-gated events list
- `components/` — Shared React components
- `lib/` — Supabase clients, shared types, cache-header constants

**Auth:** Supabase Auth via `@supabase/ssr`. `middleware.ts` protects `/admin/*` and `/events/*`, redirecting unauthenticated users to `/login`.

**Supabase clients:**
- `lib/supabase.ts` — browser singleton (`createBrowserClient`)
- `lib/supabase-server.ts` — server-side client (`createServerClient`)

**Cache headers:** All API routes must use constants from `lib/cache.ts` (`CACHE_PRIVATE_1D`, `CACHE_PRIVATE_1H`, `CACHE_PRIVATE_1Y`, `CACHE_NO_STORE`). The `private` directive prevents Netlify's CDN from caching responses — without it, the CDN serves the first cached response for all requests to the same path regardless of query params.

**API routes:**
- `gallery` / `gallery_file` — List and proxy images from GCS photo bucket (public portfolio)
- `upload` — Proxy to `event-wall-api`: delegates `init`, `batch-init`, `process`, `batch-process` actions (see upload flow below)
- `event_file` — Token-gated proxy for full-resolution event media from GCS
- `fencing` — Scrapes fencingtracker.com via `cheerio` for ratings and results
- `resume` / `portfolio_file` — Proxy PDFs/assets from GCS
- `spotify_data` / `spotify_files` — Proxy Spotify JSON data files from GCS
- `itunes_preview` — iTunes/Apple Music preview proxy

**Media:** `next-video` wraps Mux for background video. SVGs are imported as React components via `@svgr/webpack`.

**Deployment:** Netlify via `@netlify/plugin-nextjs`. Build base is `my-personal-website/`.

---

## event-wall-api

### Commands

Run from `event-wall-api/`:

```bash
uvicorn main:app --reload          # Dev server
pytest                             # Run all tests
pytest tests/test_main.py          # Run a single test file
pytest -k "test_name"              # Run a single test by name
pytest --cov --cov-report=html     # Coverage report
```

`conftest.py` patches `google.cloud.storage.Client` at collection time (so tests run without GCS credentials) and sets `API_SECRET=test-secret`.

### Architecture

**Framework:** FastAPI with async handlers.

**Key modules:**
- `main.py` — All API routes + processing orchestration
- `processors/compress_image.py` — PIL-based image compression → WebP (full + thumb)
- `processors/compress_video.py` — Shells out to the `video_processor` C++ binary (see below)
- `processors/validate.py` — Magic-byte validation for uploaded files
- `storage/gcs.py` — GCS: signed upload URLs, upload/download/delete
- `db/db.py` — Supabase DB calls via the Python `supabase` client (sync calls wrapped in `run_in_executor`)
- `monitoring/metrics.py` — Google Cloud Monitoring custom metrics

**Upload flow (two-phase GCS):**
1. Client calls `POST /upload/init` (or `/upload/batch-init`) → returns a signed GCS URL
2. Client PUTs the file directly to GCS
3. Client calls `POST /upload/process` (or `/upload/batch-process`) → queues async processing
4. `process_from_gcs` acquires `_processing_semaphore` (max 5 concurrent), downloads from GCS, calls `process_and_store`, then deletes the temp file
5. `process_and_store` compresses (image → WebP, video → H.264 via C++ binary), uploads full/thumb/(preview for video) to GCS, and updates Supabase

The legacy `POST /upload` endpoint (multipart form) still exists for small files but the two-phase flow is preferred.

**Processing state:** `processing_jobs` table in Supabase tracks `pending → processing → done/failed`. The Next.js uploader subscribes via Supabase Realtime to show live status.

**Concurrency:** `asyncio.Semaphore(5)` caps concurrent processing jobs — each video job can use ~1 GB RAM on the 8 GiB Cloud Run instance.

**Auth:** `api-secret` header validated against `API_SECRET` env var on all routes via `Depends(verify_secret)`. The Next.js `app/api/upload/` route adds this header before proxying.

**Video processor (`video_processor/`):** A C++ binary built with CMake, linking FFmpeg and OpenCV. It reads an input file and writes `full.mp4`, `preview.mp4` (6-second muted loop), and `thumb.webp` to a temp directory. Build with cmake from `video_processor/`:

```bash
cmake -B build && cmake --build build
```

The binary path is configured via `VIDEO_PROCESSOR_PATH` env var (defaults to `./video_processor`).

---

## Data model (defined in `lib/types.ts`)

- `EventRow` — event with slug, name, cover_url, upload_token, view_token
- `UploadRow` — photo/video with thumb_url, full_url, preview_url (video only), dimensions
- `CommentRow` — comment on an upload
- `AssetConversionRow` — compression stats per upload

**Event access tokens:**
- `upload_token` — short-lived, gates who can upload; passed as `?token=` on the upload URL
- `view_token` — long-lived, gates full-size asset access via `app/api/event_file/`
- `is_demo` — skips all token checks; used for the public portfolio demo event

---

## infra

`infra/event-wall-schema.sql` — Run in Supabase Dashboard → SQL Editor to apply the full schema (events, guests, uploads, processing_jobs, comments, asset_conversions tables).
