import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plan, topoOrder, cmpVersion, parseCsv, loadInput, renderMarkdown, renderHtml, diffPlans, anonymise } from "../dist/index.js";

const sys = [
  { sid: "DEV", role: "DEV", kernel: "7.93", inventoryComplete:true, components: { SAP_BASIS: "758/2", S4CORE: "107/2" } },
  { sid: "QAS", role: "QAS", kernel: "7.93", inventoryComplete:true, components: { SAP_BASIS: "758/2", S4CORE: "107/2" } },
  { sid: "PRD", role: "PRD", kernel: "7.93", inventoryComplete:true, components: { SAP_BASIS: "758/2", S4CORE: "107/2" } },
];
const note = (id, extra = {}) => ({ note: id, version: "1", component: "SAP_BASIS", correctionInstructions: 1, objects: ["PROG:ZX"], snoteApplicability: "applicable", manualActivityStatus: "none", reviewedSystems:["DEV","QAS","PRD"], prerequisitesReviewed:true, objectLockStatus:"clear", reversible:true, downtime:false, restart:false, tci:false, ...extra });
const inp = (notes, extra = {}) => ({ notes, systems: sys, implemented: [], hashes: {}, missing: [], ...extra });
const rules = p => p.findings.map(f => f.rule);

test("topo order prerequisites first", () => {
  const { order } = topoOrder([note("3", { prerequisites: ["2"] }), note("1"), note("2", { prerequisites: ["1"] })]);
  assert.deepEqual(order, ["1", "2", "3"]);
});
test("cycle detected NW011 NO-GO", () => {
  const p = plan(inp([note("1", { prerequisites: ["2"] }), note("2", { prerequisites: ["1"] })]));
  assert.ok(rules(p).includes("NW011")); assert.equal(p.verdict, "NO-GO");
});
test("missing prerequisite NW002", () => assert.ok(rules(plan(inp([note("1", { prerequisites: ["9"] })]))).includes("NW002")));
test("implemented prerequisite satisfies NW002", () => {
  const p = plan(inp([note("1", { prerequisites: ["9:1"] })], { implemented: [{ note: "9", sid: "DEV", version: "1" }] }));
  assert.ok(!rules(p).includes("NW002"));
});
test("conflict NW003", () => assert.ok(rules(plan(inp([note("1", { conflicts: ["2"] }), note("2")]))).includes("NW003")));
test("supersedes NW004", () => assert.ok(rules(plan(inp([note("1", { supersedes: ["2"] }), note("2")]))).includes("NW004")));
test("missing component NW005", () => assert.ok(rules(plan(inp([{ note: "1", correctionInstructions: 1 }]))).includes("NW005")));
test("empty metadata NW006", () => assert.ok(rules(plan(inp([{ note: "1", version: "1", component: "SAP_BASIS" }]))).includes("NW006")));
test("irreversible NW007 + rollback wording", () => {
  const p = plan(inp([note("1", { reversible: false })]));
  assert.ok(rules(p).includes("NW007")); assert.ok(p.rollback.join(" ").includes("IRREVERSIBLE"));
});
test("downtime NW008 restart NW009 tci NW010", () => {
  const r = rules(plan(inp([note("1", { downtime: true, restart: true, tci: true })])));
  assert.ok(r.includes("NW008") && r.includes("NW009") && r.includes("NW010"));
});
test("no DEV NW012", () => {
  const p = plan({ notes: [note("1")], systems: sys.slice(1), implemented: [], hashes: {}, missing: [] });
  assert.ok(rules(p).includes("NW012"));
});
test("kernel below minimum NW013", () => {
  const p = plan(inp([note("1", { kernelMin: "7.99" })])); assert.ok(rules(p).includes("NW013"));
});
test("kernel unknown NW014 not OK", () => {
  const s = sys.map(x => ({ ...x, kernel: undefined }));
  const p = plan({ notes: [note("1", { kernelMin: "7.93" })], systems: s, implemented: [], hashes: {}, missing: [] });
  assert.ok(rules(p).includes("NW014"));
});
test("component unknown NW015 / below NW016", () => {
  assert.ok(rules(plan(inp([note("1", { componentMin: "UNKNOWN_COMP:1" })]))).includes("NW015"));
  assert.ok(rules(plan(inp([note("1", { componentMin: "SAP_BASIS:758/9" })]))).includes("NW016"));
});
test("object collision NW017", () => assert.ok(rules(plan(inp([note("1"), note("2")]))).includes("NW017")));
test("no objects NW018", () => assert.ok(rules(plan(inp([note("1", { objects: [] })]))).includes("NW018")));
test("duplicate NW001", () => assert.ok(rules(plan(inp([note("1"), note("1")]))).includes("NW001")));
test("missing input INCOMPLETE NW000", () => {
  const p = plan(inp([note("1")], { missing: ["notes.csv"] }));
  assert.equal(p.verdict, "INCOMPLETE"); assert.ok(rules(p).includes("NW000"));
});
test("clean plan GO", () => assert.equal(plan(inp([note("1")])).verdict, "GO"));
test("caution verdict on medium", () => assert.equal(plan(inp([note("1", { restart: true })])).verdict, "GO-WITH-CAUTION"));
test("sequence DEV QAS PRD, implemented excluded", () => {
  const p = plan(inp([note("1"), note("2")], { implemented: [{ note: "1", sid: "DEV", version: "1" }] }));
  assert.deepEqual(p.sequence.map(s => s.system), ["DEV", "QAS", "PRD"]);
  assert.deepEqual(p.sequence[0].notes, ["2"]); assert.deepEqual(p.sequence[2].notes, ["1", "2"]);
});
test("transport plan grouped by component", () => {
  const p = plan(inp([note("1"), note("2", { component: "S4CORE" }), note("3")]));
  assert.equal(p.transports.length, 2);
});
test("checklist owners and phases", () => {
  const p = plan(inp([note("1", { manualPre: ["Create customizing entry"], manualPost: ["Run report ZX"] })]),
    "2026-12-30", { owners: { customizing: "func-team" } });
  assert.ok(p.checklist.some(c => c.owner === "func-team"));
  assert.ok(p.checklist.some(c => c.phase.includes("transport")));
  assert.ok(p.checklist.every(c => c.evidence));
});
test("test plan from objects", () => {
  const p = plan(inp([note("1", { objects: ["TABL:ZT", "TRAN:ZT1"] })]));
  assert.equal(p.testPlan.length, 2); assert.match(p.testPlan[0].test, /Dictionary/);
});
test("baseline suppresses unexpired, refires expired", () => {
  const cfg = { baseline: [{ rule: "NW009", note: "1", expires: "2027-01-01", reason: "window booked" }] };
  const p = plan(inp([note("1", { restart: true })]), "2026-12-30", cfg);
  assert.ok(!rules(p).includes("NW009")); assert.equal(p.suppressed.length, 1);
  const p2 = plan(inp([note("1", { restart: true })]), "2027-02-01", cfg);
  assert.ok(rules(p2).includes("NW009")); assert.match(p2.findings.find(f => f.rule === "NW009").message, /expired/);
});
test("cmpVersion", () => {
  assert.ok(cmpVersion("7.93", "7.89") > 0); assert.ok(cmpVersion("755/12", "755/9") > 0);
  assert.equal(cmpVersion("758/2", "758/2"), 0); assert.ok(cmpVersion("107/2", "107/4") < 0);
});
test("parseCsv quoted", () => {
  const r = parseCsv('note,title\n1,"a, b"\n2,"say ""hi"""');
  assert.equal(r[0].title, "a, b"); assert.equal(r[1].title, 'say "hi"');
});
test("diff plans", () => {
  const a = plan(inp([note("1")])); const b = plan(inp([note("1"), note("2", { restart: true })]));
  const d = diffPlans(a, b);
  assert.deepEqual(d.addedNotes, ["2"]); assert.ok(d.newFindings.length >= 1);
});
test("markdown + html render, anonymise transport", () => {
  const p = plan(inp([note("1")], { hashes: { "notes.json": "abc" } }));
  assert.match(renderMarkdown(p), /Verdict: GO/);
  assert.match(renderHtml(p), /<h1>/);
  assert.ok(!renderMarkdown(p, true).includes(p.transports[0].id));
  assert.match(anonymise("DEV"), /^anon-/);
});
test("loadInput csv notes + systems", () => {
  const d = mkdtempSync(join(tmpdir(), "snw-"));
  writeFileSync(join(d, "notes.csv"), "note,component,correctioninstructions,objects,prerequisites\n1,SAP_BASIS,2,PROG:ZX,\n2,SAP_BASIS,1,PROG:ZY,1\n");
  writeFileSync(join(d, "systems.csv"), "sid,role,kernel,components\nDEV,DEV,7.93,SAP_BASIS:758/2\nPRD,PRD,7.93,SAP_BASIS:758/2\n");
  const i = loadInput(d);
  assert.equal(i.notes.length, 2); assert.deepEqual(i.notes[1].prerequisites, ["1"]);
  assert.equal(i.systems[0].components.SAP_BASIS, "758/2");
  assert.ok(i.hashes["notes.csv"]);
});
test("sample fixture NO-GO with expected rules", () => {
  const i = loadInput(new URL("../examples/sample", import.meta.url).pathname);
  const p = plan(i, "2026-12-30", { owners: { basis: "basis-team" } });
  assert.equal(p.verdict, "NO-GO");
  for (const r of ["NW003", "NW013", "NW016"]) assert.ok(rules(p).includes(r), r);
  assert.deepEqual(p.order.slice(0, 3), ["3001001", "3001002", "3001003"]);
});
test("clean fixture GO or CAUTION only", () => {
  const i = loadInput(new URL("../examples/clean", import.meta.url).pathname);
  const p = plan(i);
  assert.equal(p.verdict, "INCOMPLETE"); assert.equal(p.bulk.automaticCandidates.length,0);
});
test("CLI exit codes", () => {
  const run = a => { try { execFileSync("node", ["dist/cli.js", ...a], { encoding: "utf8" }); return 0; } catch (e) { return e.status; } };
  assert.equal(run(["plan", "examples/sample"]), 1);
  assert.equal(run(["plan", "examples/sample", "--fail-on", "never"]), 0);
  assert.equal(run(["plan", "/nonexistent-dir-xyz"]), 2);
  assert.equal(run(["--help"]), 0);
});
test("CLI writes evidence pack", () => {
  const d = mkdtempSync(join(tmpdir(), "snw-out-"));
  assert.throws(()=>execFileSync("node", ["dist/cli.js", "plan", "examples/clean", "--out", d, "--name", "r", "--fail-on", "never"]),e=>e.status===2);
  assert.match(readFileSync(join(d, "r.md"), "utf8"), /Verdict/);
  assert.ok(JSON.parse(readFileSync(join(d, "r.json"), "utf8")).order.length >= 1);
});
