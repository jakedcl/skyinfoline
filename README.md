# SkyInfoLine

Searchable field guide to New York City buildings, from Dutch New Amsterdam to current proposals. The site uses catalog research release 0.3 with source links and stable building IDs.

## Site

- **`/`** — Map home: 3D atlas, filters, selection panel, and search (⌘K).
- **`/buildings`** — Buildings index (table/cards, filters, sort).
- **`/buildings/[id]`** — Building reference page (infobox, photos, sourced facts, peers).
- **`/architects`**, **`/styles`**, **`/eras`** — Reference indexes; **`/[slug]`** pages list linked buildings.
- **`/explore`** — Earlier list/map explore UI (still supported).
- **`/lower-manhattan-3d`** — Lower Manhattan 3D district view.
- **`/sources`**, **`/skyline`**, accessibility and privacy pages.

Header navigation covers Map, Buildings, Architects, Styles, and Eras.

## Development

Use Node 22 and run:

```sh
npm ci
npm run dev
```

Open http://localhost:3000 for the map home, or try `/buildings` and a building page such as `/buildings/nyc-…`. Search for “Jenga Building,” “30 Rock,” or “Ghostbusters Firehouse.” The map uses OpenFreeMap for its basemap and the catalog for locations. See [catalog inputs](catalog/README.md) for provenance.

Run `npm run check` for lint, type checks, and a production build.

The site is live at https://skyinfoline.dcldev.com. Pushes to `main` deploy it through Vercel, and other branches get preview deployments. See [AGENTS.md](AGENTS.md).
