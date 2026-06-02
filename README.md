# Parcel embedding backfill

Backfill script that reads `land_updated_listings`, turns the `description` field into 768-d embeddings via Vertex AI (`text-embedding-005`), and upserts into `land_updated_listings_embeddings`.

## Prerequisites

- Node 18+
- Postgres with **pgvector** (`CREATE EXTENSION vector;`)
- **Vertex AI** enabled and credentials (Application Default Credentials or `GOOGLE_APPLICATION_CREDENTIALS`)

## Setup

```bash
npm install
cp .env.example .env
# Edit .env: set DATABASE_URL and GOOGLE_CLOUD_PROJECT (and optionally GOOGLE_CLOUD_LOCATION)
```

## Run

```bash
npm run backfill:ts
```

Or build and run:

```bash
npm run build
npm run backfill
```

The script processes listings in batches of 50, skips rows with no description text, and upserts by `listing_id` (idempotent). Failed rows are logged and counted; rate limits are retried with backoff.

For long runs (e.g. Neon), the script **reconnects to Postgres periodically**, **retries** on dropped connections, and by default **skips listings that already have an embedding** so you can resume after a crash without re-calling Vertex for completed rows.

Optional `.env` settings:

- `SKIP_EXISTING=false` — re-embed every listing (default: skip rows that already exist in `land_updated_listings_embeddings`)
- `RECONNECT_EVERY=25` — reconnect every N batches (default: 25)

For very long backfills, prefer Neon’s **direct** (non-pooler) connection string if available.
