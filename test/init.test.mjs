import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadInput } from "../dist/index.js";

function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "workbench-init-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const init = (...args) => execFileSync(process.execPath, [resolve("dist/cli.js"), "init", ...args], { cwd, stdio: "pipe" });
  return { cwd, init };
}

test("init writes fictional CSVs that round-trip through loadInput", t => {
  const { cwd, init } = workspace(t);
  init("new/input");
  const input = loadInput(join(cwd, "new/input"));
  assert.deepEqual(input.missing, []);
  assert.equal(input.notes[0].note, "3001002");
  assert.deepEqual(input.notes[0].prerequisites, ["3001001:3"]);
  assert.deepEqual(input.notes[0].manualPre, ["Check example settings"]);
  assert.deepEqual(input.notes[0].manualPost, ["Verify example output"]);
  assert.deepEqual(input.systems, [{ sid: "DEV", role: "DEV", kernel: "7.93", inventoryComplete: false, components: { SAP_BASIS: "758/2" } }]);
  assert.deepEqual(input.implemented, [{ note: "3001001", sid: "DEV", version: "3", status: "complete" }]);
});

test("init checks all destinations before writing and requires --force to replace files", t => {
  const { cwd, init } = workspace(t);
  const file = join(cwd, "systems.csv");
  writeFileSync(file, "keep me");
  assert.throws(() => init(), /systems\.csv.*--force/);
  assert.deepEqual(readdirSync(cwd), ["systems.csv"]);
  assert.equal(readFileSync(file, "utf8"), "keep me");
  init("--force");
  assert.equal(loadInput(cwd).systems[0].sid, "DEV");
});
