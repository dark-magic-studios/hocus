// Import this FIRST in a test file (before any ../src import) so the global
// ~/.hocus store resolves to a throwaway temp dir for the whole process:
//   import "./global-dir-setup.js";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOCUS_GLOBAL_DIR = mkdtempSync(path.join(os.tmpdir(), "hocus-global-test-"));
