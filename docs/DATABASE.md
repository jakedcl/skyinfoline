# Database

SkyInfoLine keeps a queryable Postgres copy of the atlas in a Neon project (named `skyinfoline`, in the `dcldev` organization). The `atlas/*.jsonl` files in this repo stay the source of truth, and the website still builds from them. The database can be thrown away and rebuilt at any time.

Why Postgres on Neon: PostGIS for map and distance queries, pgvector for AI search later, trigram search for fuzzy names, and Neon branches for testing a change on a copy. Photos stay in Cloudflare R2; the `photos` table holds their URLs.

## Rebuild it

```bash
NEON_DATABASE_URL='postgresql://…' node scripts/load-atlas-db.mjs
```

- The connection string comes from the Neon console and is never committed. Keep it in an environment variable.
- The script drops and recreates the `atlas` schema from `db/schema.sql`, then loads every JSONL file. It talks to Neon over HTTPS, so it needs no Postgres driver.
- Only point it at a database meant for this. It deletes everything in the `atlas` schema first.
- After any change to `atlas/`, run it again.

## Tables (schema `atlas`)

| Table | What it holds |
| --- | --- |
| `buildings` | One row per building, with real columns for the common fields (name, borough, status, built year, type, styles, map point, significance) and the full original record in `profile`. `overview` is reserved for written overviews. |
| `building_names`, `building_addresses` | Every name and address a building has had. Search here to match a name or address. |
| `building_identifiers` | Outside IDs: BIN, BBL, landmark numbers, footprint IDs, museum tile numbers. Use these to match a new building to an existing one. |
| `evidence`, `sources` | Which source supports which fields of a building, and the source list. |
| `alternatives` | Conflicting values kept side by side, with the reason one is preferred. |
| `building_events`, `status_history`, `building_people`, `building_relationships` | Timeline, status changes, architects and owners, links between buildings. |
| `geometries` | Building outlines as map shapes. |
| `photos`, view `lead_photos` | Photo rows. `position` is display order; 0 is the lead photo. |
| `holds` | Records kept off the public site, with reasons. |

## Rules for new data

- Building IDs are stable. Never reuse or merge them because two buildings share an address.
- A new building should be matched on `building_identifiers` (BIN first) before it is added.
- Every fact needs an `evidence` row with a registered source.
- Don't put keys or connection strings in the repo.
