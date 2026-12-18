import path from "node:path";
import fsExtra from "fs-extra";
const { pathExists, readdir } = fsExtra;
import { PROJECT_SKILLS_DIR } from "./paths.js";
import { listResolvedSouls, type SoulLayer } from "./resolve.js";
import { ALL_COMPILERS } from "../compilers/index.js";
import { OPENCODE_AGENT_DIR } from "../compilers/opencode.js";

export interface TargetStatus {
  target: string;
  label: string;
  detected: boolean;
  compiledCount: number;
}

export interface AgentLayerStatus {
  id: string;
  name: string;
  /** Which resolution layers contributed, in resolution order (global < project-override < project). */
  layers: SoulLayer[];
}

export interface HocusStatus {
  installed: boolean;
  agentCount: number;
  agents: AgentLayerStatus[];
  skillCount: number;
  isUpToDate: boolean;
  statusMessage: string;
  targets: TargetStatus[];
}

const WARD_AGENT_DIR: Record<string, string> = {
  "claude-code": path.join(".claude", "agents"),
  codex: path.join(".codex", "agents"),
  opencode: path.join(".opencode", OPENCODE_AGENT_DIR),
  cursor: path.join(".cursor", "agents"),
  antigravity: path.join(".agents", "agents"),
  "command-code": path.join(".commandcode", "agents"),
  copilot: path.join(".github", "agents"),
};

export async function getHocusStatus(repoRoot: string): Promise<HocusStatus> {
  // Resolved cast: global ~/.hocus personas with per-project overrides,
  // falling back to the legacy per-project .hocus/personas dir. A malformed
  // soul must not take status down — degrade to the legacy per-file read.
  let souls;
  try {
    souls = await listResolvedSouls(repoRoot);
  } catch {
    souls = undefined;
  }
  if (!souls) {
    const dir = path.join(repoRoot, ".hocus", "personas");
    const files = (await pathExists(dir))
      ? (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".soul.md"))
      : [];
    const { parseSoulFile } = await import("../schema/soul.js");
    souls = [];
    for (const file of files) {
      try {
        souls.push({ ...parseSoulFile(path.join(dir, file)), layers: ["project" as SoulLayer] });
      } catch {
        // skip malformed soul files, as before
      }
    }
  }
  const agents: AgentLayerStatus[] = souls.map((s) => ({
    id: s.character,
    name: s.display_name,
    layers: s.layers,
  }));

  const agentCount = souls.length;
  const installed = agentCount > 0;

  // Count skills installed in .agents/skills, .agents/plugins/*/skills, .github/skills, .commandcode/skills, and legacy .claude/skills
  const skillNames = new Set<string>();
  const agentsSkillsDir = path.join(repoRoot, ".agents", "skills");
  const pluginsDir = path.join(repoRoot, ".agents", "plugins");
  const claudeSkillsDir = path.join(repoRoot, ".claude", "skills");
  const githubSkillsDir = path.join(repoRoot, ".github", "skills");
  const commandcodeSkillsDir = path.join(repoRoot, ".commandcode", "skills");

  const agentsSkills = (await readdir(agentsSkillsDir).catch(() => [] as string[])).filter((f) => !f.startsWith("."));
  for (const s of agentsSkills) skillNames.add(s);

  if (await pathExists(pluginsDir)) {
    const plugins = (await readdir(pluginsDir).catch(() => [] as string[])).filter((f) => !f.startsWith("."));
    for (const plugin of plugins) {
      const pSkillsDir = path.join(pluginsDir, plugin, "skills");
      if (await pathExists(pSkillsDir)) {
        const pSkills = (await readdir(pSkillsDir).catch(() => [] as string[])).filter((f) => !f.startsWith("."));
        for (const s of pSkills) skillNames.add(s);
      }
    }
  }

  const claudeSkills = (await readdir(claudeSkillsDir).catch(() => [] as string[])).filter((f) => !f.startsWith("."));
  for (const s of claudeSkills) skillNames.add(s);

  const githubSkills = (await readdir(githubSkillsDir).catch(() => [] as string[])).filter((f) => !f.startsWith("."));
  for (const s of githubSkills) skillNames.add(s);

  const commandcodeSkills = (await readdir(commandcodeSkillsDir).catch(() => [] as string[])).filter((f) => !f.startsWith("."));
  for (const s of commandcodeSkills) skillNames.add(s);

  const skillCount = skillNames.size;

  const dashboardExists = await pathExists(path.join(repoRoot, "dashboard.html"));

  const targets: TargetStatus[] = await Promise.all(
    ALL_COMPILERS.map(async (compiler) => {
      const detected = await compiler.detect(repoRoot);
      const relDir = WARD_AGENT_DIR[compiler.id];
      let compiledCount = 0;
      if (detected && relDir) {
        const fullDir = path.join(repoRoot, relDir);
        if (compiler.id === "antigravity") {
          const subdirs = await readdir(fullDir).catch(() => [] as string[]);
          const counts = await Promise.all(
            subdirs.map(async (subdir) =>
              (await pathExists(path.join(fullDir, subdir, "agent.md"))) ? 1 : 0
            )
          );
          compiledCount = counts.reduce<number>((a, b) => a + b, 0);
        } else {
          const files = await readdir(fullDir).catch(() => [] as string[]);
          compiledCount = files.filter((f) =>
            f.endsWith(".md") || f.endsWith(".mdc") || f.endsWith(".toml"),
          ).length;
        }
      }
      return {
        target: compiler.id,
        label: compiler.label,
        detected,
        compiledCount,
      };
    })
  );

  let isUpToDate = false;
  let statusMessage = "";

  if (!installed) {
    statusMessage = "Not installed (run hocus init)";
  } else if (!dashboardExists) {
    statusMessage = "Out-of-date (dashboard.html missing - run hocus sync)";
  } else {
    const detectedTargets = targets.filter((t) => t.detected);
    const underCompiled = detectedTargets.filter((t) => t.compiledCount < agentCount);
    if (detectedTargets.length > 0 && underCompiled.length > 0) {
      statusMessage = "Out-of-date (uncompiled agents - run hocus cast)";
    } else {
      isUpToDate = true;
      statusMessage = "Up-to-date";
    }
  }

  return {
    installed,
    agentCount,
    agents,
    skillCount,
    isUpToDate,
    statusMessage,
    targets,
  };
}
