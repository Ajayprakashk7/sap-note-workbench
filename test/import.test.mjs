import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importExports, writeImported, parseExport, classify, mapPrstatus } from "../dist/importer.js";
import { loadInput, plan } from "../dist/index.js";

const dir = (files) => {
  const d = mkdtempSync(join(tmpdir(), "snw-import-"));
  for (const [n, c] of Object.entries(files)) writeFileSync(join(d, n), c);
  return d;
};

test("parseExport: ALV title rows, sep=, semicolon, quoted cells", () => {
  const p = parseExport('Title row\nsep=;\nSAP Note;Short Text;Priority\n0003001002;"Fictional; correction";High\n');
  assert.equal(p.delimiter, ";");
  assert.equal(p.titleRowsSkipped, 1);
  assert.equal(p.rows[0].note, "0003001002");
  assert.equal(p.rows[0].title, "Fictional; correction");
});

test("classify: CVERS vs implemented vs SysRec notes list", () => {
  assert.equal(classify(["component", "release", "extrelease"], "x.csv"), "cvers");
  assert.equal(classify(["note", "version", "prstatus"], "DEV_cwbnthead.tsv"), "implemented");
  assert.equal(classify(["note", "title", "category", "prstatus"], "sysrec.csv"), "notes");
  assert.equal(classify(["sid", "kernel"], "sys.csv"), "system-info");
});

test("mapPrstatus: E/V implemented, O/U/N/- never exact-implemented", () => {
  assert.equal(mapPrstatus("E").implemented, true);
  assert.equal(mapPrstatus("V").implemented, true);
  assert.match(mapPrstatus("V").status, /Obsolete version/);
  assert.equal(mapPrstatus("O").implemented, false);
  assert.equal(mapPrstatus("U").implemented, false);
  assert.equal(mapPrstatus("N").applicability, "applicable");
  assert.equal(mapPrstatus("-").applicability, "not-applicable");
  assert.equal(mapPrstatus("Can be implemented").applicability, "applicable");
  assert.match(mapPrstatus("Z").warning, /unrecognised/);
});

test("import: CVERS + CWBNTCUST + SysRec + system-info merge into plan input", () => {
  const d = dir({
    "DEV_cvers.tsv": "COMPONENT\tRELEASE\tEXTRELEASE\nSAP_BASIS\t758\t0000000002\nS4CORE\t107\t0000000002\n",
    "QAS_cvers.csv": "Software Component,Release,SP Level\nSAP_BASIS,758,0002\nS4CORE,107,0004\n",
    "DEV_cwbnthead.tsv": "NUMM\tVERSNO\tPRSTATUS\n0003001001\t0003\tE\n0003001005\t0001\tV\n0003001006\t0002\tO\n",
    "system-info.csv": "System,Role,Kernel Release\nDEV,DEV,7.89\nQAS,QAS,7.93\n",
    "sysrec.csv": "System,SAP Note,Version,Short Text,Affected Component,Priority,Category,Implementation Status,Manual Activity,Mystery\n" +
      "DEV,0003001002,1,Fictional security,SAP_BASIS,HotNews,Security,Can be implemented,Yes,zzz\n",
  });
  const r = importExports(d);
  const dev = r.systems.find(s => s.sid === "DEV");
  assert.equal(dev.role, "DEV"); assert.equal(dev.kernel, "7.89");
  assert.equal(dev.components.SAP_BASIS, "758/2");
  assert.equal(r.systems.find(s => s.sid === "QAS").components.S4CORE, "107/4");
  assert.deepEqual(r.implemented.map(i => `${i.note}@${i.sid}v${i.version}`).sort(),
    ["3001001@DEVv3", "3001005@DEVv1"]); // O not exact-implemented
  const n2 = r.notes.find(n => n.note === "3001002");
  assert.equal(n2.systemEvidence.DEV.manualActivityStatus, "required");
  assert.equal(n2.systemEvidence.DEV.applicability, "applicable");
  assert.equal(n2.component, "SAP_BASIS");
  const sysrec = r.files.find(f => f.file === "sysrec.csv");
  assert.deepEqual(sysrec.unknownColumns, ["Mystery"]);
  assert.ok(r.unknownFields.some(u => /prerequisites/.test(u)));
  const out = join(d, "out"); writeImported(r, out);
  assert.ok(existsSync(join(out, "import-report.md")));
  const p = plan(loadInput(out), "2026-12-30", {});
  assert.ok(p.findings.some(f => f.rule === "NW019" && f.note === "3001005"));
});

test("import: kernel banner text, role never guessed", () => {
  const d = dir({
    "DEV_kernel.txt": "kernel release 7.93\npatch number 200\n",
    "DEV_cvers.tsv": "COMPONENT\tRELEASE\tEXTRELEASE\nSAP_BASIS\t758\t0002\n",
  });
  const r = importExports(d);
  assert.equal(r.systems[0].kernel, "7.93");
  assert.equal(r.systems[0].role, "");
  assert.ok(r.warnings.some(w => /role unknown/.test(w)));
  const r2 = importExports(d, { roles: { DEV: "DEV" } });
  assert.equal(r2.systems[0].role, "DEV");
});

test("import: THEMK and CWBNTVALID ids flagged, never invented as component/validity", () => {
  const d = dir({
    "notes.csv": "NUMM,VERSNO,THEMK,DEPAKID_V,DEALEID_V\n0003001009,0001,BC-UPG-NA,16929,244\n",
  });
  const r = importExports(d);
  assert.equal(r.notes[0].component, undefined);
  const w = r.files[0].warnings.join(" ");
  assert.match(w, /not a software component/);
  assert.match(w, /opaque/);
});

test("import: bundled fictional examples import and plan", () => {
  const r = importExports(new URL("../examples/imports", import.meta.url).pathname);
  assert.equal(r.systems.length, 3);
  assert.equal(r.implemented.length, 3);
  assert.ok(r.notes.length >= 7);
  const out = mkdtempSync(join(tmpdir(), "snw-out-"));
  writeImported(r, out);
  assert.match(readFileSync(join(out, "import-report.md"), "utf8"), /unknown columns/);
  const p = plan(loadInput(out), "2026-12-30", {});
  assert.ok(p.findings.some(f => f.rule === "NW019"));
});
