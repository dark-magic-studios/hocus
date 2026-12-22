import type { ZodRawShape } from "zod";

/** Shared context every tool and resource handler receives. */
export interface ToolContext {
  /** Nearest hocus project root above the launch folder, or null. */
  projectRoot: string | null;
  /** hocus CLI version, for handshakes and diagnostics. */
  version: string;
}

export interface ToolResult {
  text: string;
  isError?: boolean;
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** Optional zod raw shape for argument validation (SDK parses before the handler runs). */
  inputSchema?: ZodRawShape;
  handler: (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolResult>;
}

export interface ResourceDefinition {
  /** Static URI, e.g. `hocus://spells`. URI templates land with DMS-515. */
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
  handler: (ctx: ToolContext) => Promise<string>;
}

/**
 * Framework-agnostic registry of MCP tools and resources. Keeping the
 * definitions plain (no SDK imports) means DMS-515/516/519 can add handlers
 * and unit-test them without spinning up a transport; `src/mcp/server.ts`
 * is the only place that binds the registry to the SDK.
 */
export class McpRegistry {
  private readonly tools = new Map<string, ToolDefinition>();
  private readonly resources = new Map<string, ResourceDefinition>();

  registerTool(definition: ToolDefinition): void {
    if (this.tools.has(definition.name)) {
      throw new Error(`tool already registered: ${definition.name}`);
    }
    this.tools.set(definition.name, definition);
  }

  registerResource(definition: ResourceDefinition): void {
    if (this.resources.has(definition.uri)) {
      throw new Error(`resource already registered: ${definition.uri}`);
    }
    this.resources.set(definition.uri, definition);
  }

  listTools(): ToolDefinition[] {
    return [...this.tools.values()];
  }

  listResources(): ResourceDefinition[] {
    return [...this.resources.values()];
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    ctx: ToolContext,
  ): Promise<ToolResult> {
    const tool = this.tools.get(name);
    if (!tool) throw new Error(`unknown tool: ${name}`);
    return tool.handler(args, ctx);
  }

  async readResource(uri: string, ctx: ToolContext): Promise<string> {
    const resource = this.resources.get(uri);
    if (!resource) throw new Error(`unknown resource: ${uri}`);
    return resource.handler(ctx);
  }
}

/** The default registry every `hocus mcp` server starts with. */
export function createDefaultRegistry(): McpRegistry {
  const registry = new McpRegistry();
  registry.registerTool({
    name: "ping",
    description:
      "Confirm the hocus MCP connection. Returns the resolved project root and the hocus version.",
    handler: async (_args, ctx) => ({
      text: JSON.stringify(
        { ok: true, projectRoot: ctx.projectRoot, version: ctx.version },
        null,
        2,
      ),
    }),
  });
  return registry;
}
