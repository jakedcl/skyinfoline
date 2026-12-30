# SkyInfoLine

Searchable field guide to New York City buildings, from Dutch New Amsterdam to current proposals. The catalog combines architectural research with NYC public records. Buildings have stable IDs and source links.

## Site

- **`/`** — Map home: 3D atlas, filters, selection panel, and search (⌘K). Drop the little person on a street to look around, or light up a building to see where it shows.
- **`/buildings`** — Building cards with filters and sorting.
- **`/buildings/[id]`** — Building reference page (infobox, photos, sourced facts, peers).
- **`/architects`**, **`/styles`**, **`/eras`** — Reference indexes; **`/[slug]`** pages list linked buildings.
- **`/types`** — Building type collections with links to the filtered index and map.
- **`/explore`** — Earlier list/map explore UI (still supported).
- **`/lower-manhattan-3d`** — Lower Manhattan 3D district view.
- **`/skyline-view`** — The skyline from the ground: drag to look around, tap a building or bridge, watch the skyline grow year by year, take a quiz, or hold up your phone camera. Open it from the street panel on the map.
- **`/sources`**, **`/skyline`**, accessibility and privacy pages.
- **`/mcp`** — How to connect AI tools to the read-only MCP server.

The main tabs are Map and Browse. Browse opens Styles and links to Architects, Eras, Building types and All buildings. The footer links to building types, the historic skyline and the Lower Manhattan view.

## How data reaches the site

Neon Postgres stores the catalog, public records and review history. Photo files live in Cloudflare R2. Vercel runs `scripts/pull-catalog.mjs` before building and serves that snapshot until the next deployment. Local builds without `CATALOG_DATABASE_URL` use the checked-in export, which can lag behind Neon and omits the supplemental public records. Make catalog edits through the [database functions](docs/DATABASE.md).

The [monthly refresh](.github/workflows/monthly-data-refresh.yml) runs on the third of each month or manually from main. It requires two GitHub Actions secrets.

- `INGEST_DATABASE_URL` uses a dedicated login with the limited `catalog_ingest` role.
- `VERCEL_DEPLOY_HOOK` points to a Vercel deploy hook for main. The workflow requests a rebuild only after the data checks pass. Check the resulting deployment in Vercel and the dates on [/sources](https://skyinfoline.dcldev.com/sources) to confirm publication.

Production builds require a read-only `CATALOG_DATABASE_URL`. Keep credentials in the hosting services’ secret settings.

## MCP server

A free, read-only MCP server is at https://skyinfoline.dcldev.com/api/mcp. It needs no sign-in and no API key.

Claude Code:

```sh
claude mcp add --transport http skyinfoline https://skyinfoline.dcldev.com/api/mcp
```

Cursor (`~/.cursor/mcp.json` or a project's `.cursor/mcp.json`):

```json
{ "mcpServers": { "skyinfoline": { "url": "https://skyinfoline.dcldev.com/api/mcp" } } }
```

Setup notes for other clients are at https://skyinfoline.dcldev.com/mcp. Limits are best-effort: 60 requests a minute and 600 an hour per IP, 32 KB bodies, and capped result counts.

## Development

Use Node 22 or 24.

```sh
npm ci
npm run dev
```

Open http://localhost:3000 for the map home, or try `/buildings` and a building page such as `/buildings/nyc-…`. Search for “Jenga Building,” “30 Rock,” or “Ghostbusters Firehouse.” The map uses OpenFreeMap for its basemap and the catalog for locations. See [catalog inputs](catalog/README.md) for provenance.

Run `npm run check` for lint, type checks, atlas tests and a production build.

The site is live at https://skyinfoline.dcldev.com. Pushes to `main` deploy it through Vercel, and other branches get preview deployments. See [AGENTS.md](AGENTS.md) and the [architecture map](docs/ARCHITECTURE.md).
