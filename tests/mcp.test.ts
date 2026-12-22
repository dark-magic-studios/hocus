import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { findProjectRoot } from "../src/mcp/project-root.js";
import { McpRegistry, createDefaultRegistry, type ToolContext } from "../src/mcp/registry.js";
import { createHocusServer } from "../src/mcp/server.js";
import { PACKAGE_ROOT } from "../src/utils/paths.js";

let tempCounter = 0;

function makeTempDir(prefix: string, base = os.tmpdir()): string {
  const dir = path.join(base, `${prefix}-${process.pid}-${Date.now()}-${tempCounter++}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function makeFixture(): string {
  const dir = makeTempDir("hocus-mcp-test");
  fs.mkdirSync(path.join(dir, ".hocus"), { recursive: true });
  return dir;
}

function cleanup(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

const ctx = (projectRoot: string | null): ToolContext => ({
  projectRoot,
  version: "0.0.0-test",
});

test("findProjectRoot resolves from a nested subfolder of a project", () => {
  const dir = makeFixture();
  try {
    const nested = path.join(dir, "src", "deep", "deeper");
    fs.mkdirSync(nested, { recursive: true });
    assert.equal(findProjectRoot(nested), dir);
    assert.equal(findProjectRoot(dir), dir);
  } finally {
    cleanup(dir);
  }
});

test("findProjectRoot accepts a SOUL.md / *.soul.md marker without .hocus", () => {
  const dir = makeTempDir("hocus-mcp-soul");
  try {
    fs.writeFileSync(path.join(dir, "merlin.soul.md"), "---\nname: merlin\n---\n");
    const nested = path.join(dir, "a", "b");
    fs.mkdirSync(nested, { recursive: true });
    assert.equal(findProjectRoot(nested), dir);
  } finally {
    cleanup(dir);
  }
});

test("findProjectRoot returns null outside any project", () => {
  const dir = makeTempDir("hocus-mcp-none");
  try {
    assert.equal(findProjectRoot(dir), null);
  } finally {
    cleanup(dir);
  }
});

test("registry registers, lists, calls tools and reads resources", async () => {
  const registry = new McpRegistry();
  registry.registerTool({
    name: "echo",
    description: "echo args",
    handler: async (args) => ({ text: JSON.stringify(args) }),
  });
  registry.registerResource({
    uri: "hocus://spells",
    name: "spells",
    handler: async (c) => `root=${c.projectRoot}`,
  });

  assert.deepEqual(registry.listTools().map((t) => t.name), ["echo"]);
  assert.deepEqual(registry.listResources().map((r) => r.uri), ["hocus://spells"]);

  const result = await registry.callTool("echo", { a: 1 }, ctx(null));
  assert.equal(result.text, '{"a":1}');
  assert.equal(await registry.readResource("hocus://spells", ctx("/repo")), "root=/repo");

  await assert.rejects(() => registry.callTool("nope", {}, ctx(null)), /unknown tool: nope/);
  await assert.rejects(() => registry.readResource("hocus://nope", ctx(null)), /unknown resource/);
  assert.throws(
    () =>
      registry.registerTool({
        name: "echo",
        description: "duplicate",
        handler: async () => ({ text: "" }),
      }),
    /already registered/,
  );
});

test("default registry exposes ping with project root and version", async () => {
  const registry = createDefaultRegistry();
  const result = await registry.callTool("ping", {}, ctx("/repo"));
  const parsed = JSON.parse(result.text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.projectRoot, "/repo");
  assert.equal(parsed.version, "0.0.0-test");
});

test("SDK client over in-memory transport lists ping and calls it", async () => {
  const registry = createDefaultRegistry();
  const server = createHocusServer(registry, ctx("/repo"));
  const client = new Client({ name: "test-client", version: "0.0.1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const tools = await client.listTools();
    assert.deepEqual(tools.tools.map((t) => t.name), ["ping"]);

    const result = await client.callTool({ name: "ping", arguments: {} });
    const text = (result.content as { type: string; text: string }[])[0]?.text ?? "";
    const parsed = JSON.parse(text);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.projectRoot, "/repo");
  } finally {
    await client.close().catch(() => {});
    await server.close().catch(() => {});
  }
});

interface JsonRpcResponse {
  id?: number;
  result?: unknown;
  error?: { message: string };
}

/**
 * Minimal JSON-RPC client over the stdio transport: newline-delimited JSON
 * on stdin/stdout, exactly what StdioServerTransport speaks.
 */
class StdioSession {
  private proc: ChildProcess;
  private buffer = "";
  private nextId = 1;
  private pending = new Map<number, (value: JsonRpcResponse) => void>();
  stdoutLines: string[] = [];
  stderr = "";

  constructor(proc: ChildProcess) {
    this.proc = proc;
    proc.stdout?.on("data", (chunk: Buffer) => {
      this.buffer += chunk.toString("utf8");
      let idx = this.buffer.indexOf("\n");
      while (idx !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (line) {
          this.stdoutLines.push(line);
          try {
            const msg = JSON.parse(line) as JsonRpcResponse;
            if (typeof msg.id === "number" && this.pending.has(msg.id)) {
              this.pending.get(msg.id)!(msg);
              this.pending.delete(msg.id);
            }
          } catch {
            // recorded; asserted as a protocol-purity failure by the test
          }
        }
        idx = this.buffer.indexOf("\n");
      }
    });
    proc.stderr?.on("data", (chunk: Buffer) => {
      this.stderr += chunk.toString("utf8");
    });
  }

  request(method: string, params?: unknown, timeoutMs = 30000): Promise<JsonRpcResponse> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`timeout waiting for ${method}; stderr so far: ${this.stderr}`));
      }, timeoutMs);
      this.pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      this.proc.stdin?.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  notify(method: string, params?: unknown): void {
    this.proc.stdin?.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }

  kill(): void {
    this.proc.kill();
  }
}

test("hocus mcp serves ping over real stdio from a nested project subfolder", async () => {
  // Fixture lives inside the repo so `node --import <tsx>` resolves tsx from
  // the repo's node_modules no matter the spawn cwd.
  const fixture = makeTempDir(".mcp-fixture-", path.join(PACKAGE_ROOT, "tests"));
  const nested = path.join(fixture, "src", "deep");
  fs.mkdirSync(path.join(fixture, ".hocus"), { recursive: true });
  fs.mkdirSync(nested, { recursive: true });

  const require = createRequire(import.meta.url);
  // tsx's main export is the ESM loader (dist/loader.mjs); `tsx/esm` is the
  // API entry and does not register hooks for --import. On Windows the
  // loader must be passed as a file:// URL, not a bare C:\ path.
  const tsxLoader = pathToFileURL(require.resolve("tsx")).href;
  const cliPath = path.join(PACKAGE_ROOT, "src", "cli.ts");

  const proc = spawn(process.execPath, ["--import", tsxLoader, cliPath, "mcp"], {
    cwd: nested,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const session = new StdioSession(proc);

  try {
    const init = await session.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "stdio-test", version: "0.0.1" },
    });
    assert.equal((init.result as { serverInfo: { name: string } }).serverInfo.name, "hocus-mcp");
    session.notify("notifications/initialized");

    const tools = await session.request("tools/list");
    const toolNames = (tools.result as { tools: { name: string }[] }).tools.map((t) => t.name);
    assert.ok(toolNames.includes("ping"), `expected ping in ${toolNames.join(",")}`);

    const ping = await session.request("tools/call", { name: "ping", arguments: {} });
    const pingResult = ping.result as { content: { type: string; text: string }[]; isError: boolean };
    assert.equal(pingResult.isError, false);
    const parsed = JSON.parse(pingResult.content[0].text);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.projectRoot, fixture, "project root must resolve from the nested subfolder");

    // Protocol purity: every stdout line must be valid JSON-RPC, nothing else.
    assert.ok(session.stdoutLines.length >= 3);
    for (const line of session.stdoutLines) {
      assert.doesNotThrow(() => JSON.parse(line), `stdout line is not JSON-RPC: ${line}`);
    }
    // Logs went to stderr, not stdout.
    assert.match(session.stderr, /\[hocus-mcp\] project root:/);
    assert.match(session.stderr, /\[hocus-mcp\] listening on stdio/);
  } finally {
    session.kill();
    // Windows locks a directory that is a running process's cwd; wait for
    // the server to exit before removing the fixture.
    await new Promise<void>((resolve) => {
      if (proc.exitCode !== null || proc.signalCode !== null) return resolve();
      proc.once("exit", () => resolve());
      setTimeout(resolve, 5000);
    });
    cleanup(fixture);
  }
});
