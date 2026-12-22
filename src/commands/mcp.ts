import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createDefaultRegistry } from "../mcp/registry.js";
import { createHocusServer } from "../mcp/server.js";
import { findProjectRoot } from "../mcp/project-root.js";

/**
 * Starts the hocus MCP server over stdio. stdout is reserved for the
 * JSON-RPC protocol, so every log line goes to stderr (console.error).
 */
export async function runMcp({
  cwd,
  version,
}: {
  cwd: string;
  version: string;
}): Promise<void> {
  const err = (msg: string) => console.error(`[hocus-mcp] ${msg}`);

  const projectRoot = findProjectRoot(cwd);
  if (projectRoot) {
    err(`project root: ${projectRoot}`);
  } else {
    err("warning: no hocus project found above the launch folder; project resources will be empty");
  }

  const registry = createDefaultRegistry();
  const server = createHocusServer(registry, { projectRoot, version });
  await server.connect(new StdioServerTransport());
  err("listening on stdio");
}
