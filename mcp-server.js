import { getCatalog, recommendApps } from "./lib/catalog.js";

let buffer = "";

async function handle(request) {
  if (request.method === "initialize") {
    return {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "local-app-store", version: "0.1.0" },
    };
  }
  if (request.method === "tools/list") {
    return {
      tools: [{
        name: "recommend_apps",
        description: "Find catalog candidates using a limited OSV Git-commit lookup; this does not establish safety or installability.",
        inputSchema: {
          type: "object",
          properties: {
            request: { type: "string", description: "What the user wants to build, store, automate, or organize." },
            limit: { type: "integer", minimum: 1, maximum: 10, default: 5 },
          },
          required: ["request"],
        },
      }],
    };
  }
  if (request.method === "tools/call" && request.params?.name === "recommend_apps") {
    const args = request.params.arguments || {};
    const apps = recommendApps(await getCatalog(), args.request || "", args.limit || 5);
    return {
      content: [{
        type: "text",
        text: apps.length
          ? JSON.stringify({ recommendations: apps.map((app) => ({
              slug: app.slug,
              name: app.name,
              reason: app.tagline,
              trust: app.trust,
              listing: app.listing,
              install: app.install,
              storeUrl: "http://127.0.0.1:4173/",
            })) })
          : "No matching apps currently have a valid OSV Git-commit lookup.",
      }],
    };
  }
  if (request.method === "notifications/initialized") return null;
  throw new Error(`Unsupported MCP method: ${request.method}`);
}

process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let newline;
  while ((newline = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    if (!line) continue;
    Promise.resolve(JSON.parse(line))
      .then(handle)
      .then((result) => {
        if (result !== null) process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(line).id, result })}\n`);
      })
      .catch((error) => {
        process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(line).id, error: { code: -32603, message: error.message } })}\n`);
      });
  }
});
