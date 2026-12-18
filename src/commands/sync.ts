import path from "node:path";
import fsExtra from "fs-extra";
const { writeFile } = fsExtra;
import { log } from "../utils/log.js";
import { PROJECT_POTIONS_DIR, PROJECT_SPELLS_DIR } from "../utils/paths.js";
import { listResolvedSouls } from "../utils/resolve.js";
import { readPotions } from "../schema/potion.js";
import { readSpells, writeSpellsManifest } from "../schema/spell.js";
import { renderDashboard } from "../templates/dashboard.js";
import { getHocusStatus } from "../utils/status.js";

export interface SyncOptions {
  repoRoot: string;
  projectName?: string;
}

export async function runSync({ repoRoot, projectName }: SyncOptions): Promise<void> {
  const name = projectName ?? path.basename(repoRoot);

  const souls = await listResolvedSouls(repoRoot, name);
  const potions = await readPotions(PROJECT_POTIONS_DIR(repoRoot));
  const spellsDir = PROJECT_SPELLS_DIR(repoRoot);
  const spells = await readSpells(spellsDir);
  if (spells.length > 0) {
    await writeSpellsManifest(spellsDir, spells);
  }
  const statusInfo = await getHocusStatus(repoRoot);

  const html = renderDashboard({ projectName: name, personas: souls, potions, spells, skillsCount: statusInfo.skillCount, statusInfo });
  await writeFile(path.join(repoRoot, "dashboard.html"), html, "utf8");
  log.ok(`dashboard.html refreshed — ${souls.length} agents, ${statusInfo.skillCount} skills, ${potions.length} potions, ${spells.length} spells`);
}
