// BotArena grader entry.
//
// The arena itself is a folder of static files (game/) plus four
// screenshots of its screens. Nothing here compiles or bundles anything:
// this script only stages those two folders into the output directory
// the grader hands us, then asks the vendored make.fun helper to fold
// the staged tree into dossier.json. Keeping the staging explicit --
// walk, copy, count -- means the log line at the end can say exactly
// what left this repo, which is handy when a screenshot goes missing.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

// The two payload folders, in the order they should land in the output.
// game/ first because a staged tree without it is useless; screenshots
// second because the dossier builder wants to see them alongside it.
const PAYLOAD_FOLDERS = ["game", "screenshots"] as const;

// Caps handed to the dossier builder. They are ceilings, not targets:
// BotArena ships five small source files and four PNGs, so every number
// here sits far above the real sizes and only trips if something
// unexpected (a stray video, a node_modules dump) sneaks into game/.
const ARENA_CAPS = {
  text_max_bytes: 4 * 1024 * 1024,
  screenshots: { max: 8, max_bytes: 2 * 1024 * 1024 },
  game_max_files: 64,
  game_max_bytes: 8 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

interface FolderTally {
  folder: string;
  files: number;
  bytes: number;
}

// Directory this file lives in, i.e. the repo root, regardless of the
// working directory the grader happens to launch us from.
function repoRoot(): string {
  return dirname(fileURLToPath(import.meta.url));
}

// Where the staged tree goes: MAKEFUN_OUTPUT_DIR when set (local runs),
// otherwise the fixed /output mount the grader provides. A relative
// value is resolved against the caller's cwd, matching how a shell
// user would read `MAKEFUN_OUTPUT_DIR=out node main.ts`.
function stageRoot(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR?.trim();
  return fromEnv ? resolve(fromEnv) : "/output";
}

// Every regular file under `dir`, as paths relative to `dir`, sorted so
// the copy order (and therefore the log) is stable between runs.
// Directories themselves are not listed; they get recreated on demand
// while copying. Anything that is neither file nor directory is a
// surprise in a static payload, so refuse it loudly instead of
// silently dropping it from the submission.
function listPayloadFiles(dir: string, prefix = ""): string[] {
  const found: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      found.push(...listPayloadFiles(join(dir, entry.name), relative));
    } else if (entry.isFile()) {
      found.push(relative);
    } else {
      throw new Error(
        `botarena staging: ${relative} is neither a file nor a folder; ` +
          "the static payload should not contain links or devices",
      );
    }
  }
  return found;
}

// Copy one payload folder into the stage root, recreating subfolders
// (game/src/ in our case) as needed, and report what was moved.
function stageFolder(folder: string, fromRoot: string, toRoot: string): FolderTally {
  const sourceDir = join(fromRoot, folder);
  if (!existsSync(sourceDir) || !statSync(sourceDir).isDirectory()) {
    throw new Error(`botarena staging: missing payload folder ${sourceDir}`);
  }
  let bytes = 0;
  const files = listPayloadFiles(sourceDir);
  for (const relative of files) {
    const destination = join(toRoot, folder, relative);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(sourceDir, relative), destination);
    bytes += statSync(destination).size;
  }
  return { folder, files: files.length, bytes };
}

// Fail before copying anything if the payload is obviously incomplete:
// no entry page means there is no arena to grade, and an empty
// screenshots folder means the dossier would ship without the four
// screen captures the listing promises. Catching both here gives a
// message that names the actual problem instead of a downstream
// dossier error about a tree we staged ourselves.
function preflightPayload(fromRoot: string): void {
  const entryPage = join(fromRoot, "game", "index.html");
  if (!existsSync(entryPage) || !statSync(entryPage).isFile()) {
    throw new Error(
      `botarena staging: ${entryPage} not found; game/index.html is the arena entry page`,
    );
  }
  if (statSync(entryPage).size === 0) {
    throw new Error(`botarena staging: ${entryPage} is empty`);
  }
  const shotsDir = join(fromRoot, "screenshots");
  const pngCount = existsSync(shotsDir)
    ? listPayloadFiles(shotsDir).filter((name) =>
        name.toLowerCase().endsWith(".png"),
      ).length
    : 0;
  if (pngCount === 0) {
    throw new Error(
      `botarena staging: no .png screenshots under ${shotsDir}; ` +
        "expected the arena / replay / leaderboard / compare captures",
    );
  }
}

// After staging, prove the copy is whole: the staged entry page must
// exist with the same size as the source, and the dossier we are about
// to leave behind must be non-empty. A truncated copy that still
// "succeeded" would otherwise only surface as a broken graded page.
function verifyStagedTree(fromRoot: string, toRoot: string, dossierBytes: number): void {
  const sourceSize = statSync(join(fromRoot, "game", "index.html")).size;
  const stagedPage = join(toRoot, "game", "index.html");
  if (!existsSync(stagedPage)) {
    throw new Error(`botarena staging: ${stagedPage} missing after copy`);
  }
  const stagedSize = statSync(stagedPage).size;
  if (stagedSize !== sourceSize) {
    throw new Error(
      `botarena staging: staged game/index.html is ${stagedSize} byte(s), ` +
        `source is ${sourceSize}; copy looks truncated`,
    );
  }
  if (dossierBytes === 0) {
    throw new Error("botarena staging: dossier builder returned zero bytes");
  }
  const written = statSync(join(toRoot, "dossier.json")).size;
  if (written !== dossierBytes) {
    throw new Error(
      `botarena staging: dossier.json on disk is ${written} byte(s), ` +
        `expected ${dossierBytes}`,
    );
  }
}

function stageBotArena(): void {
  const fromRoot = repoRoot();
  const toRoot = stageRoot();
  preflightPayload(fromRoot);
  mkdirSync(toRoot, { recursive: true });

  const tallies = PAYLOAD_FOLDERS.map((folder) =>
    stageFolder(folder, fromRoot, toRoot),
  );

  // The dossier is built from the staged copy, not the repo, so what
  // gets scored is byte-for-byte what we just copied.
  const dossier = buildDossier(toRoot, ARENA_CAPS);
  writeFileSync(join(toRoot, "dossier.json"), dossier);
  verifyStagedTree(fromRoot, toRoot, dossier.byteLength);

  for (const tally of tallies) {
    console.log(
      `[botarena] staged ${tally.folder}/: ${tally.files} file(s), ${tally.bytes} byte(s)`,
    );
  }
  console.log(
    `[botarena] dossier.json: ${dossier.byteLength} byte(s) -> ${toRoot}`,
  );
}

// One clear line on failure and a non-zero exit, so the grader (and a
// human re-running locally) can tell staging broke without reading a
// stack trace. The original message is preserved verbatim.
try {
  stageBotArena();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[botarena] staging failed: ${message}`);
  process.exitCode = 1;
}
