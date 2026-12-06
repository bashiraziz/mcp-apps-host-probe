/**
 * The Express app: MCP endpoint at /mcp, compatibility page at /.
 * Vercel picks up this file and runs the default export as a function.
 * For local runs, main.ts imports it and calls listen().
 */
import { createMcpExpressApp } from "@modelcontextprotocol/express";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import cors from "cors";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { createServer } from "./mcp-server.js";

const app = createMcpExpressApp({ host: "0.0.0.0" });
app.use(cors());

// Stateless Streamable HTTP: a fresh server per request, no sessions to keep.
app.all("/mcp", async (req: Request, res: Response) => {
  const server = createServer();
  const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP error:", error);
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null });
    }
  }
});

// On Vercel, public/index.html is served by the CDN before this route is reached.
// Locally, this serves the same file.
app.get("/", (_req: Request, res: Response) => {
  const file = path.join(process.cwd(), "public", "index.html");
  if (fs.existsSync(file)) res.sendFile(file);
  else res.status(404).type("text").send("Page not built yet. Run npm run build.");
});

export default app;
