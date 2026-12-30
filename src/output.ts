import { lstatSync, linkSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmdirSync, unlinkSync, writeFileSync, type Stats } from "node:fs";
import { dirname, isAbsolute, join, parse, sep } from "node:path";

const split = process.platform === "win32" ? /[\\/]+/ : /\/+/;
const unsafe = (message: string) => new Error("Unsafe output destination: " + message);
const inspect = (path: string): Stats | undefined => lstatSync(path, { throwIfNoEntry: false });

// The standard macOS system aliases are fixed OS paths. Resolve only these
// exact aliases, not arbitrary symlinks introduced under a temp directory.
function macSystemAlias(path: string): string | undefined {
  if (process.platform !== "darwin" || (path !== "/tmp" && path !== "/var")) return undefined;
  const expected = "/private" + path;
  return realpathSync(path) === expected ? expected : undefined;
}

// Inspect raw nominated components in order, including components followed by
// '..'. Resolving the path first would silently erase a symlink/../ segment.
function checkedDirectory(raw: string, create: boolean): string {
  const absolute = isAbsolute(raw) ? raw : process.cwd() + sep + raw;
  const root = parse(absolute).root;
  let current = root;
  const rootStat = inspect(root);
  if (!rootStat?.isDirectory() || rootStat.isSymbolicLink()) throw unsafe("invalid filesystem root");
  for (const part of absolute.slice(root.length).split(split)) {
    if (!part || part === ".") continue;
    if (part === "..") { current = dirname(current); continue; }
    const next = join(current, part);
    const entry = inspect(next);
    if (entry?.isSymbolicLink()) {
      const alias = macSystemAlias(next);
      if (!alias) throw unsafe("symbolic-link directory " + next);
      current = alias;
      continue;
    }
    if (entry && !entry.isDirectory()) throw unsafe("not an ordinary directory: " + next);
    if (!entry && create) {
      try { mkdirSync(next); } catch (e: any) { if (e.code !== "EEXIST") throw e; }
      const made = inspect(next);
      if (!made?.isDirectory() || made.isSymbolicLink()) throw unsafe("directory changed while being created");
    }
    current = next;
  }
  return current;
}

function member(path: string, replace: boolean): void {
  const old = inspect(path);
  if (!old) return;
  if (!old.isFile() || old.nlink !== 1) throw unsafe("expected ordinary, singly-linked file: " + path);
  if (!replace) throw new Error(path + " already exists. Use --force to replace the templates.");
}
function sameDirectory(path: string, expected: Stats): void {
  const canonical = checkedDirectory(path, false);
  const observed = inspect(canonical);
  if (canonical !== path || !observed?.isDirectory() || observed.isSymbolicLink() ||
      observed.dev !== expected.dev || observed.ino !== expected.ino) throw unsafe("directory identity changed: " + path);
}

/** Unified init/plan/import publication policy. Each file is published by
 * name, never by opening an existing output for writing. Directory/member
 * checks are not a concurrency lock or an atomic multi-file transaction.
 * Use a dedicated trusted directory, free of concurrent/malicious writers. */
export function writePack(out: string, files: Record<string, string>, replace: boolean): string[] {
  const names = Object.keys(files);
  for (const name of names)
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(name)) throw unsafe("name must be a simple output file basename");
  // Read-only check before creating any directory, then create only the
  // canonical ordinary path. This also blocks a symlink before '..'.
  const canonical = checkedDirectory(out, false);
  const actual = checkedDirectory(canonical, true);
  if (canonical !== actual) throw unsafe("directory changed while being created");
  const owner = inspect(actual);
  if (!owner?.isDirectory()) throw unsafe("output directory unavailable");
  for (const name of names) member(join(actual, name), replace);
  sameDirectory(actual, owner);
  const stage = mkdtempSync(join(actual, ".snw-output-"));
  const stageOwner = inspect(stage)!;
  try {
    for (const name of names) {
      sameDirectory(actual, owner); sameDirectory(stage, stageOwner);
      writeFileSync(join(stage, name), files[name], { flag: "wx", mode: 0o600 });
    }
    for (const name of names) {
      sameDirectory(actual, owner); sameDirectory(stage, stageOwner);
      member(join(actual, name), replace);
      if (replace) renameSync(join(stage, name), join(actual, name));
      else linkSync(join(stage, name), join(actual, name)); // exclusive: never replaces an existing name
    }
  } finally {
    // Remove only our known staged entries; never recurse through an altered directory.
    sameDirectory(actual, owner); sameDirectory(stage, stageOwner);
    for (const name of names) {
      const path = join(stage, name);
      if (inspect(path)) unlinkSync(path);
    }
    rmdirSync(stage);
  }
  return names.map(name => join(out, name));
}
