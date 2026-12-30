import test from "node:test";
import assert from "node:assert/strict";
import { plan, analyzeBulk, renderDot, renderManualCsv, renderMarkdown, parseCsv } from "../dist/index.js";

const sys = [
  { sid: "DEV", role: "DEV", kernel: "7.93", inventoryComplete:true, components: { SAP_BASIS: "758/2", S4CORE: "107/2" } },
  { sid: "QAS", role: "QAS", kernel: "7.93", inventoryComplete:true, components: { SAP_BASIS: "758/2", S4CORE: "107/2" } },
  { sid: "PRD", role: "PRD", kernel: "7.93", inventoryComplete:true, components: { SAP_BASIS: "758/2", S4CORE: "107/2" } },
];
const note = (id, extra = {}) => ({ note: String(id), version: "1", component: "SAP_BASIS", correctionInstructions: 1, objects: [`PROG:Z${id}`], snoteApplicability: "applicable", manualActivityStatus: "none", reviewedSystems:["DEV","QAS","PRD"], prerequisitesReviewed:true, objectLockStatus:"clear", reversible:true, downtime:false, restart:false, tci:false, ...extra });
const inp = (notes, extra = {}) => ({ notes, systems: sys, implemented: [], hashes: {}, missing: [], ...extra });

test("bulk dedupe + pruning: obsolete, superseded, implemented, included-in-SP, irrelevant", () => {
  const notes = [note(1), note(1), note(2, { status: "Obsolete" }), note(3, { supersededBy: "4" }), note(4),
    note(5, { includedIn: "SAP_BASIS:758/2" }), note(6, { includedIn: "SAP_BASIS:758/9" }),
    note(7, { component: "NOT_INSTALLED" }), note(8)];
  const implemented = sys.map(s => ({ note: "8", sid: s.sid, version: "1" }));
  const b = plan(inp(notes, { implemented }), "2026-12-30", { targetComponents: { SAP_BASIS: "758/9" } }).bulk;
  assert.equal(b.duplicatesRemoved, 1); assert.equal(b.uniqueNotes, 8);
  const pruned = Object.fromEntries(b.pruned.map(p => [p.note, p.reason]));
  assert.match(pruned["2"], /Obsolete/); assert.match(pruned["3"], /superseded/);
  assert.match(pruned["5"], /already included/); assert.equal(pruned["6"],undefined);
  assert.match(pruned["7"], /not installed/); assert.match(pruned["8"], /already implemented/);
  assert.equal(b.funnel.at(-1).remaining, 3);
});
test("relevance filter usedComponents/usedObjects", () => {
  const b = analyzeBulk(inp([note(1), note(2, { component: "S4CORE" }), note(3, { objects: ["PROG:OTHER"] })]),
    { usedComponents: ["SAP_BASIS"], usedObjects: ["PROG:Z1"] });
  assert.deepEqual(b.pruned.map(p => p.note).sort(), ["2", "3"]);
});
test("compatibility matrix note x system with summary", () => {
  const p = plan(inp([note(1), note(2, { kernelMin: "7.99" }), note(3, { componentMin: "S4CORE:107/9" }),
    note(4, { componentMax: "SAP_BASIS:758/1" }), note(5, { componentMin: "UNKNOWN_COMP:1" })]));
  assert.equal(p.bulk.compatibility.length, 15);
  assert.equal(p.bulk.compatibilitySummary.compatible, 3);
  assert.equal(p.bulk.compatibilitySummary.blocked, 9);
  assert.equal(p.bulk.compatibilitySummary.unknown, 3);
  assert.equal(p.bulk.executive.ready, 0); assert.equal(p.bulk.reviewCandidates.length,1); assert.equal(p.bulk.executive.blocked, 3);
});
test("manual register consolidates same step, groups owner/type, blocking pre", () => {
  const p = plan(inp([
    note(1, { manualPre: ["Create customizing entry in ZCUST"], manualPost: ["Run report ZSETUP"] }),
    note(2, { manualPre: ["create customizing entry in ZCUST"] }),
    note(3, { manualPre: ["Restart application server"], manualPost: ["Verify result", "Run report ZSETUP", "Check customizing table content"] }),
  ]));
  const reg = p.bulk.manualRegister;
  const cust = reg.find(m => /customizing entry/i.test(m.step));
  assert.equal(cust.notes.length,1); assert.equal(cust.blocking, true); assert.equal(cust.type, "customizing");
  assert.ok(p.bulk.manualByOwner.basis.activities >= 1);
  assert.ok(p.bulk.manualByType["report-run"] >= 1);
  assert.equal(p.bulk.executive.manualHeavy, 1);
  const csv = renderManualCsv(p);
  assert.match(csv, /^id,phase,type,owner,system,transportable,blocking/); assert.match(csv, /MA-1/);
});
test("waves bundle by risk/component with effort + tci candidates", () => {
  const notes = Array.from({ length: 60 }, (_, i) => note(1000 + i, i % 10 === 0 ? { tci: true, tciReady: true } : {}));
  const b = plan(inp(notes), "2026-12-30", { waveSize: 25 }).bulk;
  assert.equal(b.waves.length, 3); assert.equal(b.waves[0].notes.length, 25);
  assert.ok(b.waves.every(w => w.effortHours > 0));
  assert.equal(b.waves.flatMap(w => w.tciCandidates).length, 6);
});
test("exceptions only: blocked/manual-heavy/irreversible/downtime", () => {
  const b = plan(inp([note(1), note(2, { kernelMin: "7.99" }), note(3, { reversible: false }), note(4, { downtime: true })])).bulk;
  assert.deepEqual(b.exceptions.map(e => e.note), ["2", "3", "4"]);
});
test("executive estimate labelled, funnel cheaper at scale", () => {
  const notes = Array.from({ length: 200 }, (_, i) => note(2000 + i));
  const e = plan(inp(notes)).bulk.executive;
  assert.ok(e.estimatedHoursFunnel < e.estimatedHoursOneByOne);
  assert.ok(e.estimatedHoursSaved > 0); assert.match(e.estimateNote, /Estimate only/);
});
test("bulk CSV import fields status/supersededBy/includedIn", () => {
  const rows = parseCsv("note,status,supersededBy,includedIn\n1,Obsolete,,\n2,,3,SAP_BASIS:758/9");
  assert.equal(rows[0].status, "Obsolete"); assert.equal(rows[1].supersededby, "3");
});
test("markdown renders executive, waves, register, exceptions", () => {
  const md = renderMarkdown(plan(inp([note(1, { manualPre: ["Create customizing entry"] }), note(2, { status: "Obsolete" })])));
  for (const s of ["Executive summary", "Compatibility matrix", "Waves", "Manual activities register", "Exceptions", "Pruned"])
    assert.match(md, new RegExp(s));
});
test("performance: 500 fictional notes planned fast", () => {
  const notes = Array.from({ length: 500 }, (_, i) => note(3000000 + i, {
    component: i % 3 ? "SAP_BASIS" : "S4CORE",
    prerequisites: i > 0 && i % 7 === 0 ? [String(3000000 + i - 1)] : [],
    manualPre: i % 5 === 0 ? ["Create customizing entry in ZCUST"] : [],
    manualPost: i % 4 === 0 ? ["Run report ZSETUP"] : [], manualActivityStatus: i % 5 === 0 || i % 4 === 0 ? "required" : "none",
    status: i % 11 === 0 ? "Obsolete" : undefined,
  }));
  const t0 = Date.now(); const p = plan(inp(notes)); const ms = Date.now() - t0;
  assert.equal(p.bulk.uniqueNotes, 500);
  assert.ok((p.bulk.reviewWaves??[]).length >= 10); assert.equal(p.bulk.waves.length,0);
  assert.ok(ms < 2000, `500 notes took ${ms}ms`);
});

test("DOT links prerequisites to dependents and marks both sides of a conflict", () => {
  const input = inp([note(1), note(2, { prerequisites: ["1:1"] }),
    note(3, { prerequisites: ["2@v1"], conflicts: ["1"] })]);
  const dot = renderDot(input, plan(input));
  assert.ok(dot.includes('"1" -> "2" [label="v1"];'));
  assert.ok(dot.includes('"2" -> "3" [label="v1"];'));
  assert.match(dot, /"1" \[label="1 \/ .*color="red".*shape=octagon/);
  assert.match(dot, /"3" \[label="3 \/ .*color="red".*shape=octagon/);
});

test("DOT labels waves and quotes external prerequisite identifiers", () => {
  const input = inp([note(1)]);
  assert.match(renderDot(input, plan(input)), /"1" \[label="1 \/ WAVE-1"/);
  const external = inp([note(2, { prerequisites: ['x"y:1'] })]);
  const dot = renderDot(external, plan(external));
  assert.ok(dot.includes('"x\\"y" -> "2"'));
  assert.match(dot, /"2" \[label="2 \/ no wave".*color="red"/);
});
