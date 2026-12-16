# Deployment readiness

## Demo deployment (default)

The checked-in `render.yaml` remains the free demo setup. It runs SQLite at `/tmp/suq.sqlite` on Render's ephemeral filesystem. Accounts, listings, messages, and all other database records can be lost when the service restarts or redeploys. The default `uploads/` directory is ephemeral too.

Do not collect real customer data on this configuration.

## Optional persistent single-instance deployment

`render.persistent.yaml` is an alternative Blueprint for a small, single-instance deployment. Select this file as the Blueprint path in Render; it does not change or replace the free demo Blueprint.

It uses:
- Render Starter compute (0.5 CPU, 512 MB RAM).
- A 5 GB persistent disk mounted at `/var/data`.
- SQLite at `/var/data/suq.sqlite`.
- Uploaded files at `/var/data/uploads`.

Based on Render's currently published rates, the compute is about $7/month and 5 GB of disk is about $1.25/month, or approximately $8.25/month before any applicable bandwidth or other usage charges. Render bills persistent disks at $0.25/GB-month. Confirm the price in the Render dashboard before deploying. A persistent disk requires a paid service and persists files across restarts/redeploys. [Render persistent disk docs](https://render.com/docs/disks) and [pricing](https://render.com/pricing).

This setup is intentionally single-instance. Render disks attach to one instance only and prevent horizontal scaling; it is a stepping stone for a small deployment, not the final architecture for a high-traffic marketplace. Keep regular off-service backups and test restores; snapshots are not a complete backup strategy.

Set `CLIENT_URL` to the actual Render URL, and enter the SMTP, Google OAuth, and Twilio values in Render's environment settings as applicable. Never commit secrets.

## PostgreSQL status

Do not set `USE_POSTGRES=true` on the deployed service and do not treat `initPostgres.js` plus CSV import as a completed application migration. The existing model and route layer still depends on synchronous SQLite calls. PostgreSQL is deliberately blocked at application startup until those call sites are converted to awaited queries and transaction-scoped client operations.

The current adapter rejects the legacy `db.sync` interface instead of simulating synchronous calls through a connection pool. Pool-queued transactions are not transaction-safe because related statements are not guaranteed to use the same PostgreSQL connection.

A safe PostgreSQL release still needs:
- Async conversion of every model, route, middleware, service, and seed/import caller.
- Review of SQLite-only SQL such as `rowid`, `GLOB`, `PRAGMA`, and date functions.
- A versioned, repeatable schema migration and a verified data migration with source/target row counts.
- Integration tests run against a real PostgreSQL service, not just SQLite CI.

For a scalable production marketplace, complete that PostgreSQL migration and use managed PostgreSQL plus durable object storage. Do not enable that path until migration tests and deployment restore checks pass.

## Local database export

`node server/scripts/export_sqlite.js` exports the database selected by `DATABASE_PATH` (or the repository's default `database.sqlite`) into `server/scripts/csv/`. These exports can contain account details, message history, and other personal data. They are ignored by Git and must never be committed. The PostgreSQL importer expects a freshly generated export; the removed tracked CSV files were stale snapshots, not fixtures.
