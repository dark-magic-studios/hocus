import path from "node:path";
import fsExtra from "fs-extra";
const { ensureDir, pathExists, readdir, readFile, writeFile, remove } = fsExtra;
import { createHash } from "node:crypto";
import matter from "gray-matter";
import { z } from "zod";
import { GLOBAL_MEMORY_DIR } from "../utils/paths.js";

/**
 * Global memory store (meta-harness pivot, Phase 4 — DMS-512 mechanics
 * relocated from per-project .hocus/memory to ~/.hocus/memory).
 *
 * Scopes: `global`, `personas/<slug>`, `projects/<project>`.
 * Entries are git-friendly markdown with frontmatter; `version` is a
 * content hash so a stale concurrent edit is rejected. Recall in v1 is
 * grep over markdown — no embeddings.
 */
export const MEMORY_SCOPES = ["global", "personas", "projects"] as const;
export type MemoryScope = `${(typeof MEMORY_SCOPES)[number]}/${string}` | "global";

export const MAX_MEMORY_FILE_BYTES = 64 * 1024;

export const MemoryFrontmatterSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  tags: z.array(z.string()).default([]),
  scope: z.string().min(1),
  persona: z.string().optional(),
  created: z.string(),
  updated: z.string(),
  /** Content hash (sha256 of body, first 16 hex chars) — the version token. */
  version: z.string().min(1),
});

export type MemoryFrontmatter = z.infer<typeof MemoryFrontmatterSchema>;

export interface MemoryEntry extends MemoryFrontmatter {
  body: string;
  file: string;
}

export class MemoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MemoryError";
  }
}

const hash = (content: string) => createHash("sha256").update(content).digest("hex").slice(0, 16);

/** Resolve a scope to a directory inside the store root, guarding traversal. */
export function scopeDir(root: string, scope: MemoryScope): string {
  const parts = scope.split("/");
  if (parts[0] === "global" && parts.length === 1) {
    // ok
  } else if ((parts[0] === "personas" || parts[0] === "projects") && parts.length === 2 && /^[a-z0-9-]+$/.test(parts[1]!)) {
    // ok
  } else {
    throw new MemoryError(`invalid memory scope "${scope}" — expected global, personas/<slug>, or projects/<name>`);
  }
  const dir = path.resolve(root, ...parts);
  if (dir !== path.resolve(root) && !dir.startsWith(path.resolve(root) + path.sep)) {
    throw new MemoryError(`scope "${scope}" escapes the memory root`);
  }
  return dir;
}

function entryFile(root: string, scope: MemoryScope, id: string): string {
  if (!/^[a-z0-9-]+$/.test(id)) throw new MemoryError(`invalid memory id "${id}"`);
  return path.join(scopeDir(root, scope), `${id}.md`);
}

export function createMemoryStore(root: string = GLOBAL_MEMORY_DIR) {
  return {
    root,

    async remember(scope: MemoryScope, input: { id: string; title: string; body: string; tags?: string[]; persona?: string }): Promise<MemoryEntry> {
      const bytes = Buffer.byteLength(input.body, "utf8");
      if (bytes > MAX_MEMORY_FILE_BYTES) {
        throw new MemoryError(`memory body exceeds ${MAX_MEMORY_FILE_BYTES} bytes (got ${bytes})`);
      }
      const now = new Date().toISOString();
      const file = entryFile(root, scope, input.id);
      if (await pathExists(file)) throw new MemoryError(`memory entry "${input.id}" already exists in scope "${scope}" — use revise`);
      const version = hash(input.body);
      const frontmatter: MemoryFrontmatter = {
        id: input.id,
        title: input.title,
        tags: input.tags ?? [],
        scope,
        persona: input.persona,
        created: now,
        updated: now,
        version,
      };
      const clean = Object.fromEntries(Object.entries(frontmatter).filter(([, v]) => v !== undefined));
      await ensureDir(path.dirname(file));
      await writeFile(file, `${matter.stringify(input.body, clean)}`, "utf8");
      return { ...frontmatter, body: input.body, file };
    },

    async recall(scope?: MemoryScope, query?: string): Promise<MemoryEntry[]> {
      const base = scope ? scopeDir(root, scope) : path.resolve(root);
      const files: string[] = [];
      const walk = async (dir: string) => {
        for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [] as fsExtra.Dirent[])) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) await walk(full);
          else if (entry.name.endsWith(".md")) files.push(full);
        }
      };
      await walk(base);
      const entries: MemoryEntry[] = [];
      for (const file of files) {
        const raw = await readFile(file, "utf8");
        const { data, content } = matter(raw);
        const parsed = MemoryFrontmatterSchema.safeParse(data);
        if (!parsed.success) continue;
        const body = content.trim();
        if (query && !body.toLowerCase().includes(query.toLowerCase()) && !parsed.data.title.toLowerCase().includes(query.toLowerCase())) continue;
        entries.push({ ...parsed.data, body, file });
      }
      return entries;
    },

    async revise(scope: MemoryScope, id: string, body: string, expectedVersion: string): Promise<MemoryEntry> {
      const file = entryFile(root, scope, id);
      if (!(await pathExists(file))) throw new MemoryError(`no memory entry "${id}" in scope "${scope}"`);
      const bytes = Buffer.byteLength(body, "utf8");
      if (bytes > MAX_MEMORY_FILE_BYTES) {
        throw new MemoryError(`memory body exceeds ${MAX_MEMORY_FILE_BYTES} bytes (got ${bytes})`);
      }
      const raw = await readFile(file, "utf8");
      const { data, content } = matter(raw);
      const parsed = MemoryFrontmatterSchema.parse(data);
      if (parsed.version !== expectedVersion) {
        throw new MemoryError(
          `stale edit rejected for "${id}": expected version ${expectedVersion}, store has ${parsed.version} — current content returned`,
        );
      }
      const version = hash(body);
      const clean = Object.fromEntries(
        Object.entries({ ...parsed, updated: new Date().toISOString(), version }).filter(([, v]) => v !== undefined),
      );
      await writeFile(file, matter.stringify(body, clean), "utf8");
      return { ...parsed, updated: clean.updated as string, version, body, file };
    },

    async forget(scope: MemoryScope, id: string): Promise<void> {
      const file = entryFile(root, scope, id);
      if (!(await pathExists(file))) throw new MemoryError(`no memory entry "${id}" in scope "${scope}"`);
      await remove(file);
    },
  };
}

export type MemoryStore = ReturnType<typeof createMemoryStore>;
