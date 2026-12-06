/**
 * Local entry point.
 *   npm start           -> HTTP on http://localhost:3001 (page at /, MCP at /mcp)
 *   npm run stdio       -> stdio, for hosts that launch the server themselves
 */
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./mcp-server.js";

async function main() {
  if (process.argv.includes("--stdio")) {
    await createServer().connect(new StdioServerTransport());
    return;
  }
  const { default: app } = await import("./app.js");
  const port = parseInt(process.env.PORT ?? "3001", 10);
  app.listen(port, (err?: Error) => {
    if (err) {
      console.error("Failed to start server:", err);
      process.exit(1);
    }
    console.log(`Page: http://localhost:${port}/  MCP: http://localhost:${port}/mcp`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
