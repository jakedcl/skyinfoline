import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  MCP_LIMITS,
  McpInputError,
  buildingsNear,
  catalogGaps,
  catalogInfo,
  getBuildingDetail,
  searchCatalog,
  viewingSpots,
} from "@/lib/mcp-catalog";

export const SERVER_INSTRUCTIONS =
  "SkyInfoLine is a sourced, read-only catalog of New York City buildings. Start with search_buildings or buildings_near, then get_building for facts, sources and photos. Always show a photo's attribution and license when you show or link the photo. Data is a build-time snapshot and may lag the city's records.";

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const text = (description: string) =>
  z.string().trim().max(MCP_LIMITS.textMaxChars).describe(description);

type ToolResult = {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(result: object): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(result) }],
    structuredContent: result as Record<string, unknown>,
  };
}

function fail(error: unknown): ToolResult {
  if (error instanceof McpInputError) {
    return { isError: true, content: [{ type: "text", text: error.message }] };
  }
  console.error(error);
  return { isError: true, content: [{ type: "text", text: "Internal error" }] };
}

function run(fn: () => object): ToolResult {
  try {
    return ok(fn());
  } catch (error) {
    return fail(error);
  }
}

/** Query layer caps free text at 120 chars; site URLs can be longer, so pull the id out first. */
function buildingRef(id: string) {
  const stripped = id.replace(/[?#].*$/, "").trim();
  const fromPath = stripped.match(/\/buildings\/(nyc-[0-9a-fA-F-]+)/);
  return fromPath?.[1] ?? stripped;
}

export function registerSkyInfoLineTools(server: McpServer) {
  server.registerTool("search_buildings", {
    title: "Search buildings",
    description:
      "Search the public SkyInfoLine catalog by name, alias, address, architect, style, era, borough, building type, status group or designation. Returns ranked building cards with id, name, URL, location, year and the first photo's full credit. Era may be a key (dutch_colonial, english_colonial_revolution, early_republic, industrial_city, early_high_rise, pre_zoning_boom, setback_and_art_deco, postwar_modern, late_20th_century, early_21st_century, recent_21st_century, future_project) or its label. Type is one of the catalog type groups (Apartments and tenements, Banks and exchanges, Civic and public safety, Clubs and meeting halls, Culture and recreation, Education and libraries, Health and welfare, Hotels and lodging, Houses, Industrial and warehouses, Offices, stores and lofts, Religious, Stables and garages, Transportation and utilities, Other). Unknown era, borough, type, status or designation values return the allowed list. When you show or link a photo, always print its attribution and license.",
    inputSchema: z.object({
      query: text("Name, alias or address to search for.").optional(),
      architect: text("Architect name; matches from the start of a word.").optional(),
      style: text("Architectural style; matches from the start of a word.").optional(),
      era: text("Era key or label, case-insensitive. Unknown values return the allowed list.").optional(),
      borough: text("One of Manhattan, Brooklyn, Queens, Bronx, Staten Island.").optional(),
      type: text("Building type group, case-insensitive. Unknown values return the allowed list.").optional(),
      status: z.enum(["standing", "lost", "projects", "other"]).optional()
        .describe("Status group: standing, lost, projects, or other."),
      designation: z.enum(["landmark", "district", "nrhp"]).optional()
        .describe("landmark (LPC individual), district (historic district), or nrhp (National Register)."),
      limit: z.number().int().min(1).max(MCP_LIMITS.searchMax).optional()
        .describe(`How many cards to return (1–${MCP_LIMITS.searchMax}, default ${MCP_LIMITS.searchDefault}).`),
      offset: z.number().int().min(0).max(MCP_LIMITS.offsetMax).optional()
        .describe(`Skip this many matches (0–${MCP_LIMITS.offsetMax}, default 0).`),
    }),
    annotations: READ_ONLY,
  }, async (args) => run(() => searchCatalog(args)));

  server.registerTool("get_building", {
    title: "Get building",
    description:
      "Look up one public SkyInfoLine building by id (nyc-…), a /buildings/<id> path, a site URL, or an exact name or alias. Returns facts, dates, people, heights, designations, timeline, sources and photos. When you show or link a photo, always print its attribution and license.",
    inputSchema: z.object({
      id: z.string().trim().min(1).max(200)
        .describe("Building id, /buildings/<id> path, full site URL, or exact name or alias."),
    }),
    annotations: READ_ONLY,
  }, async ({ id }) => {
    try {
      const detail = getBuildingDetail(buildingRef(id));
      if (!detail) {
        return {
          isError: true,
          content: [{
            type: "text",
            text: `No public SkyInfoLine building matches ${id}; try search_buildings`,
          }],
        };
      }
      return ok(detail);
    } catch (error) {
      return fail(error);
    }
  });

  server.registerTool("buildings_near", {
    title: "Buildings near a point",
    description:
      "Find public SkyInfoLine buildings near a latitude and longitude in New York City. Returns cards sorted by distance, with distance in metres and bearing in degrees. When you show or link a photo, always print its attribution and license.",
    inputSchema: z.object({
      lat: z.number().describe("Latitude in decimal degrees. Must fall inside New York City (about 40.4–41.0)."),
      lng: z.number().describe("Longitude in decimal degrees. Must fall inside New York City (about −74.3 to −73.6)."),
      radius_m: z.number().int().min(1).max(MCP_LIMITS.nearMaxRadiusM).optional()
        .describe(`Search radius in metres (1–${MCP_LIMITS.nearMaxRadiusM}, default ${MCP_LIMITS.nearDefaultRadiusM}).`),
      limit: z.number().int().min(1).max(MCP_LIMITS.nearMax).optional()
        .describe(`How many buildings to return (1–${MCP_LIMITS.nearMax}, default ${MCP_LIMITS.nearDefault}).`),
    }),
    annotations: READ_ONLY,
  }, async (args) => run(() => buildingsNear(args)));

  server.registerTool("best_viewing_spots", {
    title: "Best viewing spots",
    description:
      "Return scored public viewing spots for SkyInfoLine landmarks (Woolworth Building, Empire State Building, Chrysler Building, Brooklyn Bridge). Omit landmark to list every landmark. A name substring or a building id also works. Empty matches still include the available landmark names so you can retry. Spots are scored from 3D massing; the /views page does the same for any building, on a map.",
    inputSchema: z.object({
      landmark: text("Landmark name, name substring, or building id. Omit to return every landmark.").optional(),
    }),
    annotations: READ_ONLY,
  }, async (args) => run(() => viewingSpots(args)));

  server.registerTool("catalog_gaps", {
    title: "Catalog gaps",
    description:
      "List public SkyInfoLine buildings that are missing a year, a photo, a map point or a map outline. Counts cover every matching public building; the page of results lists ids and names already on the public site. Use this to see where the catalog is thin.",
    inputSchema: z.object({
      missing: z.array(z.enum(["year", "photo", "map_point", "map_outline"])).max(4).optional()
        .describe("Gap kinds to require. Default: buildings missing any of the four kinds."),
      borough: text("Limit to one borough, case-insensitive.").optional(),
      status: z.enum(["standing", "lost", "projects", "other"]).optional()
        .describe("Status group: standing, lost, projects, or other."),
      limit: z.number().int().min(1).max(MCP_LIMITS.gapsMax).optional()
        .describe(`How many buildings to return (1–${MCP_LIMITS.gapsMax}, default ${MCP_LIMITS.gapsDefault}).`),
      offset: z.number().int().min(0).max(MCP_LIMITS.offsetMax).optional()
        .describe(`Skip this many matches (0–${MCP_LIMITS.offsetMax}, default 0).`),
    }),
    annotations: READ_ONLY,
  }, async (args) => run(() => catalogGaps(args)));

  server.registerResource("catalog-info", "skyinfoline://catalog/info", {
    title: "Catalog info",
    description: "Public SkyInfoLine catalog counts, snapshot kind, and photo-license note.",
    mimeType: "application/json",
  }, async (uri) => {
    const info = catalogInfo();
    return {
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(info),
      }],
    };
  });
}
