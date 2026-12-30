import Link from "next/link";
import { pageMetadata } from "@/lib/site-metadata";
import "./mcp.css";

export const metadata = pageMetadata(
  "/mcp",
  "MCP server for AI tools",
  "Connect an AI assistant to SkyInfoLine’s free, read-only catalog of New York City buildings, with sources and photo credits.",
);

const endpoint = "https://skyinfoline.dcldev.com/api/mcp";

const tools = [
  {
    name: "search_buildings",
    does: "Find buildings by name, address, architect, style, era, borough, building type, status (standing, lost, projects, other) or designation (landmark, district, nrhp).",
    example: '{"architect":"cass gilbert"}',
  },
  {
    name: "get_building",
    does: "One building’s facts, dates, architects, styles, timeline, numbered sources, page link, and photos with credits and licenses. Takes an id, a building page URL or an exact name.",
    example: '{"id":"Chrysler Building"}',
  },
  {
    name: "buildings_near",
    does: "Catalog buildings within a radius of a point, with distance and bearing.",
    example: '{"lat":40.7484,"lng":-73.9857,"radius_m":300}',
  },
  {
    name: "best_viewing_spots",
    does: "Public spots with the clearest view of a landmark, scored from the 3D city model with the same math as the viewing-spots page.",
    example: '{"landmark":"Empire State Building"}',
  },
  {
    name: "catalog_gaps",
    does: "Public buildings missing a year, a photo, a map point or a map outline, with counts.",
    example: '{"missing":["photo"],"borough":"Brooklyn"}',
  },
];

export default function McpPage() {
  return (
    <article className="frame message-page policy-page mcp-page">
      <h1>MCP server for AI tools</h1>
      <p>
        SkyInfoLine has a free, read-only MCP server so an AI assistant can look up New York City buildings
        from the same catalog as this site. Every fact can be traced to its sources. There is no sign-in and
        no API key, and the server cannot change anything.
      </p>
      <p>
        MCP is the Model Context Protocol: a standard way for assistants such as Claude, Cursor and Codex
        to call tools on a remote server.
      </p>

      <nav className="source-index" aria-label="On this page">
        <ul>
          <li><a href="#mcp-endpoint">Endpoint</a></li>
          <li><a href="#mcp-connect">Connect</a></li>
          <li><a href="#mcp-tools">Tools</a></li>
          <li><a href="#mcp-ask">Questions to try</a></li>
          <li><a href="#mcp-data">Data, photos and limits</a></li>
        </ul>
      </nav>

      <section aria-labelledby="mcp-endpoint">
        <h2 id="mcp-endpoint">Endpoint</h2>
        <p>
          Point your client at <code>{endpoint}</code>. The transport is Streamable HTTP, and the server
          is stateless.
        </p>
        <pre><code>{endpoint}</code></pre>
      </section>

      <section aria-labelledby="mcp-connect">
        <h2 id="mcp-connect">Connect</h2>
        <p>Pick the client you use. After it connects, ask in ordinary language; the assistant chooses the tools.</p>

        <h3>Claude Code</h3>
        <p>In a terminal, not inside a Claude session:</p>
        <pre><code>{`claude mcp add --transport http skyinfoline ${endpoint}`}</code></pre>

        <h3>Cursor</h3>
        <p>
          Add this to <code>~/.cursor/mcp.json</code> for every project, or to a project’s{" "}
          <code>.cursor/mcp.json</code>. Grok Build reads the same files.
        </p>
        <pre><code>{`{
  "mcpServers": {
    "skyinfoline": {
      "url": "${endpoint}"
    }
  }
}`}</code></pre>

        <h3>T3 Code and other JSON-config clients</h3>
        <p>
          T3 Code can take the same <code>mcpServers</code> block with <code>url</code>. Add it in
          Settings → Tools, or in <code>~/.t3/userdata/settings.json</code>. T3 Code also runs agents
          such as Claude Code and Codex; you can add the server to that agent’s own MCP config instead.
        </p>
        <pre><code>{`{
  "mcpServers": {
    "skyinfoline": {
      "url": "${endpoint}"
    }
  }
}`}</code></pre>
        <p>For Codex CLI, put this in <code>~/.codex/config.toml</code>:</p>
        <pre><code>{`[mcp_servers.skyinfoline]
url = "${endpoint}"`}</code></pre>

        <h3>Claude Desktop and claude.ai</h3>
        <p>
          Open the Connectors directory, choose Add, then Add custom connector, and paste the URL.
          If Claude asks how to sign in, choose No sign-in. On a Team or Enterprise plan, an Owner
          adds the connector under Organization settings → Connectors. Older help pages said
          Settings → Connectors; the current path starts from Connectors.
        </p>
        <pre><code>{endpoint}</code></pre>

        <h3>Stdio-only clients</h3>
        <p>
          If a client can only start a local command, use <code>mcp-remote</code> as a bridge:
        </p>
        <pre><code>{`{
  "command": "npx",
  "args": ["-y", "mcp-remote", "${endpoint}"]
}`}</code></pre>

        <h3>Quick test from a terminal</h3>
        <p>
          Run the MCP Inspector, then connect to the URL with transport Streamable HTTP:
        </p>
        <pre><code>npx @modelcontextprotocol/inspector</code></pre>
        <p className="mcp-note">You can also start it already pointed at the server:</p>
        <pre><code>{`npx @modelcontextprotocol/inspector --server-url ${endpoint} --transport http`}</code></pre>
      </section>

      <section aria-labelledby="mcp-tools">
        <h2 id="mcp-tools">Tools</h2>
        <p>The server offers five tools and one resource. Search returns at most 25 buildings.</p>
        <div className="mcp-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Tool</th>
                <th scope="col">What it does</th>
                <th scope="col">Example input</th>
              </tr>
            </thead>
            <tbody>
              {tools.map((tool) => (
                <tr key={tool.name}>
                  <td data-label="Tool"><code>{tool.name}</code></td>
                  <td data-label="What it does">{tool.does}</td>
                  <td data-label="Example input"><code>{tool.example}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          The resource <code>skyinfoline://catalog/info</code> returns catalog counts and notes about the data.
        </p>
      </section>

      <section aria-labelledby="mcp-ask">
        <h2 id="mcp-ask">Questions to try</h2>
        <ul>
          <li>Who designed the Woolworth Building, and what are your sources?</li>
          <li>What catalogued buildings are within 300 m of Grand Central?</li>
          <li>Where’s the best public spot to see the Chrysler Building?</li>
          <li>Which Brooklyn landmarks still have no photo?</li>
        </ul>
        <p>
          Viewing spots on the site are listed at <Link href="/views">/views</Link>. Sources used on
          building pages are listed at <Link href="/sources">/sources</Link>.
        </p>
      </section>

      <section aria-labelledby="mcp-data">
        <h2 id="mcp-data">Data, photos and limits</h2>
        <p>
          The server reads the same build-time snapshot as the website. A catalog change shows up after
          the next deploy. The running server does not query the database.
        </p>
        <p>
          <code>get_building</code> returns numbered sources for the facts it shows, plus a link to the
          building page.
        </p>
        <p>
          Photos keep their own licenses, such as Creative Commons or public domain. Anyone who shows a
          photo must show its attribution and license. Each photo in a response includes a ready-made{" "}
          <code>attribution</code> line.
        </p>
        <p>
          Limits are best-effort: up to 60 requests a minute and 600 an hour per IP, request bodies up
          to 32 KB, at most 25 search results, 50 nearby results (radius up to 2 km), and 100 gap rows
          per call.
        </p>
      </section>
    </article>
  );
}
