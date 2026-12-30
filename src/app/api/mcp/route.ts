import { createMcpHandler } from "mcp-handler";
import { registerSkyInfoLineTools, SERVER_INSTRUCTIONS } from "@/lib/mcp-server";
import { guardMcpRequest } from "@/lib/mcp-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const mcp = createMcpHandler((server) => registerSkyInfoLineTools(server), {
  serverInfo: { name: "skyinfoline", version: "1.0.0" },
  instructions: SERVER_INSTRUCTIONS,
});

async function handler(request: Request) {
  const blocked = guardMcpRequest(request);
  return blocked ?? mcp(request);
}

export { handler as GET, handler as POST, handler as DELETE };
