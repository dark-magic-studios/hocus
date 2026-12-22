import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpRegistry, ToolContext } from "./registry.js";

/**
 * Binds a plain McpRegistry to the SDK's high-level McpServer. Tools and
 * resources registered later (DMS-515 read tools, DMS-516 memory tools,
 * DMS-519 summon) flow through the same path with no server changes.
 */
export function createHocusServer(
  registry: McpRegistry,
  ctx: ToolContext,
): McpServer {
  const server = new McpServer({ name: "hocus-mcp", version: ctx.version });

  for (const tool of registry.listTools()) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.inputSchema ?? {},
      },
      async (args) => {
        try {
          const result = await tool.handler(args, ctx);
          return {
            content: [{ type: "text" as const, text: result.text }],
            isError: result.isError ?? false,
          };
        } catch (err) {
          return {
            content: [
              {
                type: "text" as const,
                text: err instanceof Error ? err.message : String(err),
              },
            ],
            isError: true,
          };
        }
      },
    );
  }

  for (const resource of registry.listResources()) {
    server.registerResource(
      resource.name,
      resource.uri,
      {
        description: resource.description,
        mimeType: resource.mimeType,
      },
      async (uri) => ({
        contents: [
          {
            uri: uri.href,
            text: await resource.handler(ctx),
            mimeType: resource.mimeType ?? "text/plain",
          },
        ],
      }),
    );
  }

  return server;
}
