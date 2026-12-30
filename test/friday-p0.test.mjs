import test from "node:test";
import assert from "node:assert/strict";
import { plan, renderMarkdown, renderManualCsv, isTransportableStep } from "../dist/index.js";

const sys = [
  { sid: "DEV", role: "DEV", kernel: "7.93", inventoryComplete:true, components: { SAP_BASIS: "758/9", S4CORE: "107/2" } },
  { sid: "QAS", role: "QAS", kernel: "7.93", inventoryComplete:true, components: { SAP_BASIS: "758/2", S4CORE: "107/2" } },
  { sid: "PRD", role: "PRD", kernel: "7.93", inventoryComplete:true, components: { SAP_BASIS: "758/2", S4CORE: "107/2" } },
];
const note = (id, extra = {}) => ({
  note: String(id), version: "1", component: "SAP_BASIS", correctionInstructions: 1,
  objects: [`PROG:Z${id}`], snoteApplicability: "applicable", manualActivityStatus: "none", reviewedSystems:["DEV","QAS","PRD"], prerequisitesReviewed:true, objectLockStatus:"clear", reversible:true, downtime:false, restart:false, tci:false, ...extra,
});
const inp = (notes, extra = {}) => ({ notes, systems: sys, implemented: [], hashes: {}, missing: [], ...extra });
const cell = (p, id, sid) => p.bulk.compatibility.find(c => c.note === String(id) && c.system === sid);

test("P0 obsolete version implemented is NOT pruned; disposition exception + NW019", () => {
  const p = plan(inp([note(1, { status: "Obsolete", version: "2" }), note(2)],
    { implemented: [{ note: "1", sid: "PRD", version: "2" }] }));
  assert.ok(!p.bulk.pruned.some(x => x.note === "1"), "obsolete implemented must not be pruned");
  assert.ok(p.findings.some(f => f.rule === "NW019" && f.note === "1"));
  assert.ok(p.bulk.exceptions.some(e => e.note === "1" && /NOT pruned/.test(e.reasons.join(" "))));
  assert.ok(!p.bulk.automaticCandidates.includes("1"));
  assert.ok(!p.order.includes("1"), "obsolete implemented version is not in implementation order");
  assert.equal(cell(p, 1, "DEV").status, "blocked");
  // Obsolete and NOT implemented still prunes.
  const p2 = plan(inp([note(1, { status: "Obsolete" })]));
  assert.ok(p2.bulk.pruned.some(x => x.note === "1"));
});

test("P0 prerequisite completion requires exact version AND exact system", () => {
  // Implemented only in QAS, wrong version in DEV: does not satisfy DEV prerequisite.
  const bad = plan(inp([note(2, { prerequisites: ["9:3"] })],
    { implemented: [{ note: "9", sid: "QAS", version: "3" }, { note: "9", sid: "DEV", version: "2" }] }));
  assert.ok(bad.findings.some(f => f.rule === "NW002" && /exact version/.test(f.message)));
  assert.equal(cell(bad, 2, "DEV").status, "blocked");
  assert.equal(cell(bad, 2, "QAS").status, "compatible");
  assert.ok(!bad.bulk.automaticCandidates.includes("2"));
  // Exact version in DEV satisfies; QAS/PRD cells still require their own completion or transport of prerequisite.
  const good = plan(inp([note(2, { prerequisites: ["9:3"] })],
    { implemented: [{ note: "9", sid: "DEV", version: "3" }] }));
  assert.ok(!good.findings.some(f => f.rule === "NW002"));
  assert.deepEqual(good.bulk.automaticCandidates, []);
  assert.equal(cell(good, 2, "PRD").status, "blocked");
  // No version specified: exact completion cannot be proved.
  const unknown = plan(inp([note(2, { prerequisites: ["9"] })],
    { implemented: [{ note: "9", sid: "DEV", version: "3" }] }));
  assert.ok(unknown.findings.some(f => f.rule === "NW002"));
  // Prerequisite in plan at wrong version blocks.
  const wrongPlan = plan(inp([note(9, { version: "2" }), note(2, { prerequisites: ["9:3"] })]));
  assert.ok(wrongPlan.findings.some(f => f.rule === "NW002"));
  assert.ok(!wrongPlan.bulk.automaticCandidates.includes("2"));
});

test("P0 DEV SP inclusion does not prune QAS/PRD", () => {
  const p = plan(inp([note(1, { includedIn: "SAP_BASIS:758/9" })]));
  assert.ok(!p.bulk.pruned.some(x => x.note === "1"), "DEV-only inclusion must not prune globally");
  assert.equal(cell(p, 1, "DEV").status, "included");
  assert.equal(cell(p, 1, "QAS").status, "compatible");
  assert.equal(cell(p, 1, "PRD").status, "compatible");
  assert.deepEqual(p.sequence.find(s => s.system === "DEV").notes, []);
  assert.deepEqual(p.sequence.find(s => s.system === "QAS").notes, ["1"]);
  assert.deepEqual(p.sequence.find(s => s.system === "PRD").notes, ["1"]);
  assert.ok(!p.bulk.automaticCandidates.includes("1"), "no DEV batch entry needed");
  // Included in ALL systems does prune.
  const allSys = sys.map(s => ({ ...s, inventoryComplete:true, components: { SAP_BASIS: "758/9" } }));
  const p2 = plan({ notes: [note(1, { includedIn: "SAP_BASIS:758/9" })], systems: allSys, implemented: [], hashes: {}, missing: [] });
  assert.ok(p2.bulk.pruned.some(x => x.note === "1" && /all systems/.test(x.reason)));
});

test("P0 waves preserve topological order (no risk/component resort)", () => {
  // Dependent is low-risk SAP_BASIS; prerequisite is high-risk (downtime) S4CORE.
  // Old risk/component sort would move the dependent first. Waves must not.
  const notes = [
    note(1, { component: "S4CORE" }),
    note(2, { prerequisites: ["1:1"] }),
    note(3, { prerequisites: ["2:1"] }),
    note(4), note(5), note(6),
  ];
  const p = plan(inp(notes), "2026-12-30", { waveSize: 2 });
  const flat = p.bulk.waves.flatMap(w => w.notes);
  assert.deepEqual(flat, p.bulk.automaticCandidates);
  assert.ok(flat.indexOf("1") < flat.indexOf("2") && flat.indexOf("2") < flat.indexOf("3"));
  const waveOf = id => p.bulk.waves.findIndex(w => w.notes.includes(id));
  assert.ok(waveOf("1") <= waveOf("2") && waveOf("2") <= waveOf("3"),
    "prerequisite must be in same or earlier wave");
});

test("P0 manual/unknown, missing applicability, locked, unready TCI excluded from automatic candidates", () => {
  const p = plan(inp([
    note(1),
    note(2, { manualActivityStatus: "required", manualPost: ["Run report ZSETUP"] }),
    note(3, { manualActivityStatus: "unknown" }),
    note(4, { manualActivityStatus: undefined }),
    note(5, { snoteApplicability: undefined }),
    note(6, { snoteApplicability: "not-applicable" }),
    note(7, { lockedObjects: ["PROG:Z7"] }),
    note(8, { tci: true, tciReady: false }),
    note(9, { tci: true }), // readiness missing = unready
    note(10, { tci: true, tciReady: true }),
    note(11, { prerequisites: ["2:1"] }), // depends on manual note: not automatic either
  ]));
  assert.deepEqual(p.bulk.automaticCandidates, []); assert.deepEqual(p.bulk.reviewCandidates,["1","10"]);
  const excl = Object.fromEntries(p.bulk.automaticExclusions.map(x => [x.note, x.reasons.join("; ")]));
  assert.match(excl["2"], /manual activity required/);
  assert.match(excl["3"], /manual activity status unknown/);
  assert.match(excl["4"], /manual activity status unknown/);
  assert.match(excl["5"], /applicability missing\/unknown/);
  assert.match(excl["6"], /not applicable/);
  assert.match(excl["7"], /locked object/);
  assert.match(excl["8"], /TCI package not ready/);
  assert.match(excl["9"], /TCI package not ready/);
  assert.match(excl["11"], /prerequisite 2 is not an automatic candidate/);
  assert.deepEqual(p.bulk.reviewWaves.flatMap(w => w.tciCandidates), ["10"]);
  for (const id of ["2", "3", "5", "7", "8"]) assert.ok(p.bulk.exceptions.some(e => e.note === id), id);
});

test("P0 nontransportable manual steps never consolidated across systems", () => {
  const p = plan(inp([
    note(1, { manualActivityStatus: "required", manualPre: ["Create customizing entry in ZCUST"], manualPost: ["Run report ZSETUP"] }),
    note(2, { manualActivityStatus: "required", manualPre: ["Create customizing entry in ZCUST"], manualPost: ["Run report ZSETUP"] }),
  ]));
  const cust = p.bulk.manualRegister.filter(m => /customizing entry/i.test(m.step));
  assert.equal(cust.length, 6, "unverified customising transportability repeats per system and note");
  assert.ok(cust.every(c=>!c.transportable && c.notes.length===1));
  const run = p.bulk.manualRegister.filter(m => /Run report ZSETUP/i.test(m.step));
  assert.equal(run.length, 6, "nontransportable report run repeats per system and note");
  assert.deepEqual(run.map(m => m.system).sort(), ["DEV","DEV","PRD","PRD","QAS","QAS"]);
  assert.ok(run.every(m => m.transportable === false));
  assert.ok(run.every(m => m.notes.length === 1), "no unproved cross-note consolidation");
  assert.match(renderManualCsv(p), /system,transportable/);
  assert.equal(isTransportableStep("Maintain number range interval"), false);
  assert.equal(isTransportableStep("Create customizing entry [nontransportable]"), false);
  assert.equal(isTransportableStep("Update table content [transportable]"), true);
  // Checklist repeats nontransportable steps per system too.
  assert.ok(p.checklist.some(c => c.phase.includes("PRD") && /nontransportable/.test(c.step)));
});

test("P0 docs/report frame waves as native SNOTE Batch Processing, not a replacement engine", () => {
  const md = renderMarkdown(plan(inp([note(1)])));
  assert.match(md, /native SNOTE Batch Processing/);
  assert.match(md, /not a replacement engine/);
  assert.match(md, /automatic candidates for native SNOTE Batch Processing/);
});
