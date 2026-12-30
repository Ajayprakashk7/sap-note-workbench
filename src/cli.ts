#!/usr/bin/env node
import { existsSync, writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadInput, loadConfig, plan, renderMarkdown, renderHtml, renderManualCsv, renderDot, diffPlans, VERSION, type Plan } from "./index.js";
import { importExports, writeImported } from "./importer.js";

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const has = (n: string) => args.includes(n);
if (!cmd || cmd === "--help" || cmd === "-h") {
  console.log(`sap-note-workbench ${VERSION}
Offline SAP Note implementation planning from user-supplied metadata.
Never connects to SAP. Contains no SAP Note text.

Usage:
  sap-note-workbench init [dir] [--force]   Write fictional CSV templates (default: current directory)
  sap-note-workbench plan <input-dir> [--as-of YYYY-MM-DD] [--out DIR] [--name NAME]
                                      [--anonymise] [--fail-on no-go|caution|never] [--json]
  sap-note-workbench diff <old-plan.json> <new-plan.json>
  sap-note-workbench import <export-dir> --out <input-dir> [--sid DEV] [--system DEV:DEV]...
      Convert ALV exports (SE16N CWBNTCUST/CWBNTHEAD, CVERS, SNOTE/System
      Recommendations note list, System > Status, disp+work -V) into an input
      dir + mapping report. Never connects to SAP, never handles credentials.

Input dir: notes.json|notes.csv, systems.json|systems.csv,
           implemented.csv|implemented.json (optional), config.json (optional)
Exit: 0 GO, 1 GO-WITH-CAUTION/NO-GO per --fail-on, 2 INCOMPLETE/usage error`);
  process.exit(cmd ? 0 : 2);
}
if (cmd === "init") {
  const paths = args.slice(1).filter(a => a !== "--force");
  if (paths.length > 1 || paths[0]?.startsWith("-")) {
    console.error("usage: sap-note-workbench init [dir] [--force]");
    process.exit(2);
  }
  const out = paths[0] ?? ".";
  const templates = {
    "notes.csv": "note,version,component,prerequisites,manualActivityStatus,manualPre,manualPost\n" +
      "3001002,1,SAP_BASIS,3001001:3,required,Check example settings,Verify example output\n",
    "systems.csv": "sid,role,kernel,components\nDEV,DEV,7.93,SAP_BASIS:758/2\n",
    "implemented.csv": "note,sid,version,status\n3001001,DEV,3,complete\n",
  };
  try {
    mkdirSync(out, { recursive: true });
    const force = has("--force");
    const existing = Object.keys(templates).find(name => existsSync(join(out, name)));
    if (existing && !force) throw new Error(`${existing} already exists. Use --force to replace the templates.`);
    for (const [name, csv] of Object.entries(templates)) {
      writeFileSync(join(out, name), csv, { flag: force ? "w" : "wx" });
    }
    console.log(`CSV templates written to ${out}. Replace the fictional rows before planning.`);
  } catch (e: any) { console.error(`init error: ${e.message}`); process.exit(2); }
  process.exit(0);
}
if (cmd === "diff") {
  if (!args[1] || !args[2]) { console.error("diff needs two plan JSON files"); process.exit(2); }
  const a = JSON.parse(readFileSync(args[1], "utf8")) as Plan;
  const b = JSON.parse(readFileSync(args[2], "utf8")) as Plan;
  console.log(JSON.stringify(diffPlans(a, b), null, 2));
  process.exit(0);
}
if (cmd === "import") {
  const out = flag("--out");
  if (!args[1] || !out) { console.error("import needs <export-dir> --out <input-dir>"); process.exit(2); }
  const roles: Record<string, string> = {};
  args.forEach((a, i) => { if (a === "--system" && args[i + 1]) { const [sid, role] = args[i + 1].split(":"); if (sid && role) roles[sid.toUpperCase()] = role.toUpperCase(); } });
  try {
    const r = importExports(args[1], { sid: flag("--sid"), roles });
    const written = writeImported(r, out);
    console.log(`Imported ${r.notes.length} notes, ${r.systems.length} systems (${r.systems.map(s => s.sid + "/" + (s.role || "?")).join(", ") || "none"}), ${r.implemented.length} implemented rows`);
    for (const f of r.files) console.log(`  ${f.file}: ${f.kind} ${f.rowsOut}/${f.rowsIn} rows${f.unknownColumns.length ? " unknown columns: " + f.unknownColumns.join(", ") : ""}`);
    for (const w of r.warnings) console.log(`  warning: ${w}`);
    for (const u of r.unknownFields) console.log(`  still unknown: ${u}`);
    for(const issue of r.blockingIssues) console.error("  BLOCKED: "+issue);
    console.log(`Input dir + mapping report written to ${out} (${written.length} files). Next: sap-note-workbench plan ${out}`);
    if(r.blockingIssues.length)process.exit(2);
  } catch (e: any) { console.error(`import error: ${e.message}`); process.exit(2); }
  process.exit(0);
}
if (cmd !== "plan" || !args[1]) { console.error("unknown command; try --help"); process.exit(2); }
const dir = args[1];
const asOf = flag("--as-of") ?? new Date().toISOString().slice(0, 10);
if(!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||Number.isNaN(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf){console.error("Invalid --as-of date");process.exit(2);}
let p: Plan, input: ReturnType<typeof loadInput>;
try { input = loadInput(dir); p = plan(input, asOf, loadConfig(dir)); }
catch (e: any) { console.error(`input error: ${e.message}`); process.exit(2); }
const anon = has("--anonymise");
if(anon)console.error("Privacy warning: --anonymise masks transport identifiers in Markdown/HTML only. JSON/CSV and other fields remain private; do not share without review.");
const out = flag("--out");
if (out) {
  mkdirSync(out, { recursive: true });
  const name = flag("--name") ?? "note-plan";
  writeFileSync(join(out, `${name}.md`), renderMarkdown(p, anon));
  writeFileSync(join(out, `${name}.html`), renderHtml(p, anon));
  writeFileSync(join(out, `${name}.json`), JSON.stringify(p, null, 2) + "\n");
  writeFileSync(join(out, `${name}-graph.dot`), renderDot(input, p));
  writeFileSync(join(out, `${name}-manual-checklist.csv`), renderManualCsv(p));
}
if (has("--json")) console.log(JSON.stringify(p, null, 2));
else {
  console.log(`Verdict: ${p.verdict}  notes: ${p.order.length}  findings: ${p.findings.length}` +
    ` (critical ${p.findings.filter(f => f.severity === "critical").length})`);
  console.log(`Order: ${p.order.length > 20 ? p.order.slice(0, 20).join(" -> ") + ` -> … (${p.order.length} notes, full order in report)` : p.order.join(" -> ") || "none"}`);
  if (p.bulk) { const e = p.bulk.executive;
    console.log(`Bulk: ${e.total} unique, ${e.pruned} pruned, ${e.ready} ready in ${e.waves} wave(s), ${e.blocked} blocked, ${p.bulk.exceptions.length} exceptions for human review`);
    console.log(`Manual review activities: ${p.bulk.manualRegister.length} scoped; ${e.estimatedHoursOneByOne===null?"effort estimate withheld (whole-plan review held)":`estimated ${e.estimatedHoursOneByOne}h one-by-one vs ${e.estimatedHoursFunnel}h funnel (estimate)`}`);
  }
  for (const f of p.findings.slice(0, 30)) console.log(`  ${f.severity.toUpperCase()} ${f.rule}${f.note ? " note " + f.note : ""}: ${f.message}`);
  if (p.findings.length > 30) console.log(`  …and ${p.findings.length - 30} more findings (see report)`);
  if (out) console.log(`Evidence pack written to ${out}`);
}
const failOn = flag("--fail-on") ?? "no-go";
if (p.verdict === "INCOMPLETE") process.exit(2);
if (failOn === "never") process.exit(0);
if (p.verdict === "NO-GO") process.exit(1);
if (failOn === "caution" && p.verdict === "GO-WITH-CAUTION") process.exit(1);
process.exit(0);
