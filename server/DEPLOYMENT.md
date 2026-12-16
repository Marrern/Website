# Deployment readiness

## Current Render blueprint

The checked-in `render.yaml` is intentionally a low-cost demo setup. It runs SQLite at `/tmp/suq.sqlite` on a free instance. That filesystem is ephemeral, so listings, accounts, messages, and other database records must be treated as disposable across restarts or redeploys. Files served from the local `uploads/` directory are also not durable.

Do not collect real customer data on this configuration. A production marketplace needs durable database and file storage.

## PostgreSQL status

Do not set `USE_POSTGRES=true` on the deployed service and do not treat `initPostgres.js` plus CSV import as a completed application migration. The existing model and route layer still depends on synchronous SQLite calls. PostgreSQL is deliberately blocked at application startup until those call sites are converted to awaited queries and transaction-scoped client operations.

The current adapter also rejects the legacy `db.sync` interface instead of simulating synchronous calls through a connection pool. Pool-queued transactions are not transaction-safe because related statements are not guaranteed to use the same PostgreSQL connection.

A safe PostgreSQL release still needs:
- Async conversion of every model, route, middleware, service, and seed/import caller.
- Review of SQLite-only SQL such as `rowid`, `GLOB`, `PRAGMA`, and date functions.
- A versioned, repeatable schema migration and a verified data migration with source/target row counts.
- Integration tests run against a real PostgreSQL service, not just SQLite CI.

## Production storage choices

Use either a paid Render service with a persistent disk for the SQLite database (and a separately durable upload store), or complete the PostgreSQL migration and use a managed PostgreSQL database plus durable object storage. Do not enable either production path until the deployment has been tested with backups and restore procedures.

## Local database export

`node server/scripts/export_sqlite.js` exports the database selected by `DATABASE_PATH` (or the repository's default `database.sqlite`) into `server/scripts/csv/`. These exports can contain account details, message history, and other personal data. They are ignored by Git and must never be committed. The PostgreSQL importer expects a freshly generated export; the removed tracked CSV files were stale snapshots, not fixtures.
