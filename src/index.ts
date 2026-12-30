import { createHash } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, basename } from "node:path";

export const VERSION = "1.1.0";
export type Severity = "critical" | "high" | "medium" | "low";
export interface NoteMeta {
  note: string; version?: string; title?: string; component?: string; priority?: string;
  prerequisites?: string[]; conflicts?: string[]; supersedes?: string[];
  correctionInstructions?: number; manualPre?: string[]; manualPost?: string[];
  objects?: string[]; kernelMin?: string; componentMin?: string;
  downtime?: boolean; restart?: boolean; tci?: boolean; reversible?: boolean;
  status?: string; supersededBy?: string; includedIn?: string; componentMax?: string; category?: string;
}
export interface SystemInfo { sid: string; role: string; kernel?: string; components?: Record<string, string>; }
export interface Implemented { note: string; sid: string; version?: string; }
export interface Finding { rule: string; severity: Severity; note?: string; system?: string; message: string; }
export interface ChecklistItem { phase: string; note: string; step: string; owner: string; evidence: string; }
export interface Plan {
  verdict: "GO" | "GO-WITH-CAUTION" | "NO-GO" | "INCOMPLETE";
  asOf: string; order: string[]; findings: Finding[];
  sequence: { system: string; role: string; notes: string[] }[];
  transports: { id: string; component: string; notes: string[]; type: string }[];
  checklist: ChecklistItem[]; testPlan: { note: string; object: string; test: string }[];
  rollback: string[]; flags: { downtime: string[]; restart: string[]; tci: string[]; irreversible: string[] };
  hashes: Record<string, string>; suppressed: Finding[]; bulk: BulkAnalysis;
}
export interface CompatCell { note: string; system: string; status: "compatible"|"blocked"|"unknown"|"implemented"|"pruned"; reasons: string[]; }
export interface ManualActivity { id: string; phase: "pre"|"post"; step: string; type: string; owner: string; notes: string[]; blocking: boolean; effortMinutes: number; }
export interface Wave { id: string; notes: string[]; components: string[]; risk: string; manualActivities: number; tciCandidates: string[]; effortHours: number; }
export interface BulkAnalysis {
  totalImported: number; duplicatesRemoved: number; uniqueNotes: number;
  pruned: { note: string; reason: string }[]; funnel: { stage: string; remaining: number; removed: number }[];
  compatibility: CompatCell[]; compatibilitySummary: Record<string, number>;
  manualRegister: ManualActivity[]; manualByOwner: Record<string, { activities: number; notes: number; effortHours: number; blocking: number }>;
  manualByType: Record<string, number>;
  waves: Wave[]; exceptions: { note: string; reasons: string[] }[];
  executive: { total: number; ready: number; blocked: number; unknown: number; manualHeavy: number; pruned: number; waves: number;
    estimatedHoursOneByOne: number; estimatedHoursFunnel: number; estimatedHoursSaved: number; estimateNote: string };
}
export interface Input { notes: NoteMeta[]; systems: SystemInfo[]; implemented: Implemented[]; hashes: Record<string, string>; missing: string[]; }
export interface Config { baseline?: { rule: string; note?: string; expires: string; reason: string }[]; owners?: Record<string, string>;
  usedComponents?: string[]; usedObjects?: string[]; targetComponents?: Record<string, string>; waveSize?: number;
  effort?: { reviewMinutesPerNote?: number; batchMinutesPerNote?: number; waveOverheadMinutes?: number; manualMinutesPerActivity?: number }; }

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const anonymise = (s: string) => "anon-" + sha("sap-note-workbench:" + s).slice(0, 10);

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let cur: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { cur.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; cur.push(cell); cell = ""; if (cur.some(x => x.trim())) rows.push(cur); cur = []; }
    else cell += c;
  }
  if (cell || cur.length) { cur.push(cell); if (cur.some(x => x.trim())) rows.push(cur); }
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ""));
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}
const list = (v: unknown): string[] => Array.isArray(v) ? v.map(String).filter(Boolean)
  : typeof v === "string" && v.trim() ? v.split(/[;|]/).map(s => s.trim()).filter(Boolean) : [];
const bool = (v: unknown) => v === true || /^(true|yes|y|1|x)$/i.test(String(v ?? ""));
function noteFromRow(raw: Record<string, any>): NoteMeta {
  const r: Record<string, any> = {};
  for (const [k, v] of Object.entries(raw)) r[k.toLowerCase().replace(/[^a-z0-9]/g, "")] = v;
  return {
    note: String(r.note ?? r.notenumber ?? r.id ?? ""), version: r.version ? String(r.version) : undefined,
    title: r.title ? String(r.title) : undefined, component: r.component ? String(r.component) : undefined,
    priority: r.priority ? String(r.priority) : undefined,
    prerequisites: list(r.prerequisites ?? r.prereq), conflicts: list(r.conflicts), supersedes: list(r.supersedes),
    correctionInstructions: r.correctioninstructions !== undefined ? Number(r.correctioninstructions) : undefined,
    manualPre: list(r.manualpre), manualPost: list(r.manualpost), objects: list(r.objects),
    kernelMin: r.kernelmin ? String(r.kernelmin) : undefined, componentMin: r.componentmin ? String(r.componentmin) : undefined,
    downtime: bool(r.downtime), restart: bool(r.restart), tci: bool(r.tci),
    status: r.status ? String(r.status) : undefined, supersededBy: r.supersededby ? String(r.supersededby) : undefined,
    includedIn: r.includedin ? String(r.includedin) : undefined, componentMax: r.componentmax ? String(r.componentmax) : undefined,
    category: r.category ? String(r.category) : undefined,
    reversible: r.reversible === undefined ? undefined : bool(r.reversible),
  };
}
export function loadInput(dir: string): Input {
  const hashes: Record<string, string> = {}; const missing: string[] = [];
  const read = (names: string[]) => {
    for (const n of names) { const p = join(dir, n); if (existsSync(p)) { const t = readFileSync(p, "utf8"); hashes[n] = sha(t); return t; } }
    return null;
  };
  let notes: NoteMeta[] = [];
  const nj = read(["notes.json"]); const nc = nj ? null : read(["notes.csv"]);
  if (nj) notes = (JSON.parse(nj) as any[]).map(noteFromRow);
  else if (nc) notes = parseCsv(nc).map(noteFromRow);
  else missing.push("notes.json|notes.csv");
  let systems: SystemInfo[] = [];
  const sj = read(["systems.json"]); const sc = sj ? null : read(["systems.csv"]);
  if (sj) systems = JSON.parse(sj);
  else if (sc) systems = parseCsv(sc).map(r => ({
    sid: r.sid || r.system || "", role: (r.role || "").toUpperCase(), kernel: r.kernel || undefined,
    components: Object.fromEntries(list(r.components).map(c => { const [k, v] = c.split(":"); return [k.trim(), (v || "").trim()]; })),
  }));
  else missing.push("systems.json|systems.csv");
  let implemented: Implemented[] = [];
  const ic = read(["implemented.csv"]); const ij = ic ? null : read(["implemented.json"]);
  if (ic) implemented = parseCsv(ic).map(r => ({ note: r.note, sid: r.sid || r.system, version: r.version || undefined }));
  else if (ij) implemented = JSON.parse(ij);
  notes = notes.filter(n => n.note);
  return { notes, systems, implemented, hashes, missing };
}
export function loadConfig(dir: string): Config {
  const p = join(dir, "config.json"); if (!existsSync(p)) return {};
  const c = JSON.parse(readFileSync(p, "utf8"));
  if (c.baseline) for (const b of c.baseline) {
    if (!b.rule || !b.expires || !b.reason) throw new Error("config baseline entries need rule, expires, reason");
    if (isNaN(Date.parse(b.expires))) throw new Error(`config baseline expires not a date: ${b.expires}`);
  }
  return c;
}
// Compare dotted/SP versions: "7.93" > "7.89", "755/12" > "755/9", "2023/4" etc.
export function cmpVersion(a: string, b: string): number {
  const pa = a.split(/[./_-]/).map(x => parseInt(x, 10)), pb = b.split(/[./_-]/).map(x => parseInt(x, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (isNaN(x) || isNaN(y)) return a < b ? -1 : a > b ? 1 : 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}
export function topoOrder(notes: NoteMeta[]): { order: string[]; cycle: string[] } {
  const ids = new Set(notes.map(n => n.note));
  const indeg = new Map<string, number>(), adj = new Map<string, string[]>();
  for (const n of notes) { indeg.set(n.note, 0); adj.set(n.note, []); }
  for (const n of notes) for (const p of n.prerequisites ?? []) if (ids.has(p)) {
    adj.get(p)!.push(n.note); indeg.set(n.note, indeg.get(n.note)! + 1);
  }
  const queue = notes.map(n => n.note).filter(id => indeg.get(id) === 0).sort();
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!; order.push(id);
    for (const m of adj.get(id)!.sort()) { indeg.set(m, indeg.get(m)! - 1); if (indeg.get(m) === 0) { queue.push(m); queue.sort(); } }
  }
  const done = new Set(order); return { order, cycle: notes.map(n => n.note).filter(id => !done.has(id)) };
}
const ownerFor = (step: string, cfg: Config) => {
  const s = step.toLowerCase();
  const key = /customiz|config|table content|number range/.test(s) ? "customizing"
    : /test|verify|check result/.test(s) ? "functional"
    : /kernel|restart|downtime|database|index/.test(s) ? "basis"
    : /report|program|run /.test(s) ? "developer" : "basis";
  return cfg.owners?.[key] ?? key;
};
export function plan(input: Input, asOf = "2026-12-30", cfg: Config = {}): Plan {
  const findings: Finding[] = []; const notes = input.notes;
  const byId = new Map(notes.map(n => [n.note, n]));
  const impl = new Set(input.implemented.map(i => `${i.note}@${i.sid}`));
  const implAny = new Set(input.implemented.map(i => i.note));
  if (input.missing.length) findings.push({ rule: "NW000", severity: "critical", message: `Missing input: ${input.missing.join(", ")} — plan is INCOMPLETE, never assume OK` });
  const dup = notes.map(n => n.note).filter((v, i, a) => a.indexOf(v) !== i);
  for (const d of new Set(dup)) findings.push({ rule: "NW001", severity: "high", note: d, message: `Duplicate note metadata for ${d}` });
  for (const n of notes) {
    for (const p of n.prerequisites ?? []) if (!byId.has(p) && !implAny.has(p))
      findings.push({ rule: "NW002", severity: "critical", note: n.note, message: `Prerequisite ${p} neither in plan nor implemented anywhere` });
    for (const c of n.conflicts ?? []) if (byId.has(c))
      findings.push({ rule: "NW003", severity: "critical", note: n.note, message: `Conflicts with ${c}, which is also in the plan` });
    for (const s of n.supersedes ?? []) if (byId.has(s))
      findings.push({ rule: "NW004", severity: "high", note: n.note, message: `Supersedes ${s} — remove ${s} from the plan` });
    if (!n.component) findings.push({ rule: "NW005", severity: "medium", note: n.note, message: "No component in metadata — applicability cannot be proved" });
    if (n.correctionInstructions === undefined && !n.tci && !(n.manualPre?.length || n.manualPost?.length))
      findings.push({ rule: "NW006", severity: "medium", note: n.note, message: "No correction instructions, TCI or manual steps recorded — verify metadata completeness" });
    if (n.reversible === false) findings.push({ rule: "NW007", severity: "high", note: n.note, message: "Marked irreversible — rollback is restore/forward-fix only" });
    if (n.downtime) findings.push({ rule: "NW008", severity: "high", note: n.note, message: "Requires downtime — schedule a maintenance window" });
    if (n.restart) findings.push({ rule: "NW009", severity: "medium", note: n.note, message: "Requires system restart after implementation" });
    if (n.tci) findings.push({ rule: "NW010", severity: "medium", note: n.note, message: "TCI note — SPAM import of the TCI package precedes SNOTE implementation" });
  }
  const { order, cycle } = topoOrder(notes);
  if (cycle.length) findings.push({ rule: "NW011", severity: "critical", message: `Prerequisite cycle: ${cycle.join(", ")}` });
  const roleRank = (r: string) => ({ DEV: 0, QAS: 1, PRD: 2 } as any)[r] ?? 1;
  const systems = [...input.systems].sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.sid.localeCompare(b.sid));
  if (!systems.some(s => s.role === "DEV")) findings.push({ rule: "NW012", severity: "critical", message: "No DEV system in inventory — SNOTE implementation must start in DEV, never QAS/PRD" });
  for (const sys of systems) for (const id of order) {
    const n = byId.get(id)!;
    if (impl.has(`${id}@${sys.sid}`)) continue;
    if (n.kernelMin && sys.kernel && cmpVersion(sys.kernel, n.kernelMin) < 0)
      findings.push({ rule: "NW013", severity: "critical", note: id, system: sys.sid, message: `Kernel ${sys.kernel} below minimum ${n.kernelMin}` });
    if (n.kernelMin && !sys.kernel)
      findings.push({ rule: "NW014", severity: "high", note: id, system: sys.sid, message: `Kernel unknown, note needs >= ${n.kernelMin} — UNKNOWN, not OK` });
    if (n.componentMin) {
      const [comp, min] = n.componentMin.split(":").map(s => s.trim());
      const have = sys.components?.[comp];
      if (!have) findings.push({ rule: "NW015", severity: "high", note: id, system: sys.sid, message: `Component ${comp} level unknown, note needs >= ${min}` });
      else if (cmpVersion(have, min) < 0) findings.push({ rule: "NW016", severity: "critical", note: id, system: sys.sid, message: `${comp} ${have} below minimum ${min}` });
    }
  }
  // Object collisions: two notes touching same object need ordering attention
  const objOwner = new Map<string, string>();
  for (const id of order) for (const o of byId.get(id)!.objects ?? []) {
    const prev = objOwner.get(o);
    if (prev && prev !== id) findings.push({ rule: "NW017", severity: "medium", note: id, message: `Object ${o} also touched by ${prev} — implement in plan order, retest both` });
    objOwner.set(o, id);
  }
  const sequence = systems.map(sys => ({
    system: sys.sid, role: sys.role,
    notes: order.filter(id => !impl.has(`${id}@${sys.sid}`)),
  }));
  const compGroups = new Map<string, string[]>();
  for (const id of order) { const c = byId.get(id)!.component ?? "UNKNOWN"; compGroups.set(c, [...(compGroups.get(c) ?? []), id]); }
  const dev = systems.find(s => s.role === "DEV")?.sid ?? "DEV";
  const transports = [...compGroups.entries()].sort().map(([component, ns], i) => ({
    id: `${dev}K9${String(10000 + i * 10).slice(1)}`, component, notes: ns,
    type: ns.some(id => byId.get(id)!.tci) ? "workbench + TCI (SPAM first)" : "workbench",
  }));
  const checklist: ChecklistItem[] = [];
  for (const id of order) {
    const n = byId.get(id)!;
    for (const s of n.manualPre ?? []) checklist.push({ phase: "pre-implementation (DEV)", note: id, step: s, owner: ownerFor(s, cfg), evidence: "screenshot/log + transport entry" });
    if (n.tci) checklist.push({ phase: "pre-implementation (DEV)", note: id, step: "Import TCI package via SPAM, then implement in SNOTE", owner: cfg.owners?.basis ?? "basis", evidence: "SPAM log" });
    checklist.push({ phase: "implementation (DEV)", note: id, step: `Download signed note, implement in SNOTE in ${dev}, assign transport, review object changes`, owner: cfg.owners?.basis ?? "basis", evidence: "SNOTE status + transport" });
    for (const s of n.manualPost ?? []) checklist.push({ phase: "post-implementation (DEV)", note: id, step: s, owner: ownerFor(s, cfg), evidence: "screenshot/log + transport entry" });
    checklist.push({ phase: "transport", note: id, step: "Release transport, import QAS, retest; import PRD only after QAS sign-off. Never run SNOTE in QAS/PRD", owner: cfg.owners?.basis ?? "basis", evidence: "STMS import log RC=0/4" });
    if (n.restart) checklist.push({ phase: "post-import", note: id, step: "Restart system in agreed window, verify work processes and jobs", owner: cfg.owners?.basis ?? "basis", evidence: "SM50/SM37 check" });
  }
  const testPlan = order.flatMap(id => (byId.get(id)!.objects ?? []).map(object => ({
    note: id, object,
    test: /^(PROG|REPS|CLAS|FUGR|FUNC)/i.test(object) ? "Unit/regression test of changed code path + symptom reproduction"
      : /^(TABL|DTEL|DOMA|VIEW)/i.test(object) ? "Dictionary activation check + dependent program smoke test"
      : /^(TRAN|SMIM|WDYN)/i.test(object) ? "Transaction smoke test with business user"
      : "Smoke test of affected function + symptom reproduction",
  })));
  if (!testPlan.length && order.length) findings.push({ rule: "NW018", severity: "medium", message: "No affected objects in metadata — test plan cannot be generated" });
  const rollback = [
    "Before DEV implementation: record note versions and object versions; ensure transports are not yet released.",
    ...order.filter(id => byId.get(id)!.reversible !== false).map(id => `Note ${id}: de-implement via SNOTE reset in DEV, transport the reset through QAS/PRD in reverse order.`),
    ...order.filter(id => byId.get(id)!.reversible === false).map(id => `Note ${id}: IRREVERSIBLE — rollback is system restore or forward-fix note only; get explicit approval.`),
    "Manual steps: reverse customizing/table-content changes from recorded before-values in the checklist evidence.",
    "If PRD import fails mid-sequence: stop, do not import later transports, assess with sap-import-guard before retrying.",
  ];
  const suppressed: Finding[] = [];
  const active = findings.filter(f => {
    const b = (cfg.baseline ?? []).find(x => x.rule === f.rule && (!x.note || x.note === f.note));
    if (b && Date.parse(b.expires) >= Date.parse(asOf)) { suppressed.push(f); return false; }
    if (b) f.message += ` (baseline expired ${b.expires} — re-fired)`;
    return true;
  });
  const verdict = input.missing.length ? "INCOMPLETE"
    : active.some(f => f.severity === "critical") ? "NO-GO"
    : active.some(f => f.severity === "high" || f.severity === "medium") ? "GO-WITH-CAUTION" : "GO";
  return {
    verdict, asOf, order, findings: active, sequence, transports, checklist, testPlan, rollback,
    flags: {
      downtime: order.filter(id => byId.get(id)!.downtime), restart: order.filter(id => byId.get(id)!.restart),
      tci: order.filter(id => byId.get(id)!.tci), irreversible: order.filter(id => byId.get(id)!.reversible === false),
    },
    hashes: input.hashes, suppressed, bulk: analyzeBulk(input, cfg, active),
  };
}
export function diffPlans(a: Plan, b: Plan) {
  const key = (f: Finding) => `${f.rule}|${f.note ?? ""}|${f.system ?? ""}|${f.message}`;
  const sa = new Set(a.findings.map(key)), sb = new Set(b.findings.map(key));
  return {
    verdictFrom: a.verdict, verdictTo: b.verdict,
    addedNotes: b.order.filter(x => !a.order.includes(x)), removedNotes: a.order.filter(x => !b.order.includes(x)),
    newFindings: b.findings.filter(f => !sa.has(key(f))), resolvedFindings: a.findings.filter(f => !sb.has(key(f))),
  };
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
export function renderMarkdown(p: Plan, anon = false): string {
  const m = (s: string) => anon ? s.replace(/\b[A-Z][A-Z0-9]{2}K9\d+\b/g, x => anonymise(x)) : s;
  const L: string[] = [`# SAP Note implementation plan`, ``, `**Verdict: ${p.verdict}** · as of ${p.asOf} · offline metadata only, no SAP Note text, no SAP connection`, ``];
  if (p.bulk) {
    const b = p.bulk, e = b.executive;
    L.push(`## Executive summary (bulk funnel)`, ``,
      `- Notes: ${e.total} unique (${b.totalImported} imported, ${b.duplicatesRemoved} duplicates removed) · ready: ${e.ready} · blocked: ${e.blocked} · unknown compatibility: ${e.unknown} · manual-heavy: ${e.manualHeavy} · pruned: ${e.pruned} · waves: ${e.waves}`,
      `- Estimated effort: ${e.estimatedHoursOneByOne}h one-by-one vs ${e.estimatedHoursFunnel}h funnel (saved ~${e.estimatedHoursSaved}h). ${e.estimateNote}`, ``);
    L.push(`## Funnel`, ``, ...b.funnel.map(f => `- ${f.stage}: ${f.remaining} remaining (${f.removed} removed)`), ``);
    if (b.pruned.length) L.push(`### Pruned (no human review needed)`, ``,
      ...b.pruned.slice(0, 50).map(x => `- ${x.note}: ${x.reason}`),
      ...(b.pruned.length > 50 ? [`- …and ${b.pruned.length - 50} more (see JSON)`] : []), ``);
    L.push(`## Compatibility matrix summary (note x system, pre-DEV check)`, ``,
      ...Object.entries(b.compatibilitySummary).sort().map(([k, v]) => `- ${k}: ${v} cells`), ``);
    L.push(`## Waves (bundle compatible notes; TCI candidates flagged)`, ``,
      ...(b.waves.length ? b.waves.map(w => `- **${w.id}** risk=${w.risk} components=${w.components.join(",")} notes=${w.notes.length} manual=${w.manualActivities} tci=${w.tciCandidates.length} est=${w.effortHours}h: ${w.notes.join(", ")}`) : ["- none"]), ``);
    L.push(`## Manual activities register (consolidated across notes)`, ``,
      ...Object.entries(b.manualByOwner).sort().map(([o, v]) => `- owner ${o}: ${v.activities} activities (${v.blocking} blocking), ${v.notes} note-links, ~${Math.round(v.effortHours * 10) / 10}h`),
      ``, ...b.manualRegister.slice(0, 100).map(m => `- [ ] ${m.id} (${m.phase}${m.blocking ? ", blocking" : ""}) ${m.step} · owner: ${m.owner} · type: ${m.type} · notes: ${m.notes.join(", ")}`),
      ...(b.manualRegister.length > 100 ? [`- …and ${b.manualRegister.length - 100} more (see manual checklist CSV/JSON)`] : []), ``);
    L.push(`## Exceptions — human review only for these`, ``,
      ...(b.exceptions.length ? b.exceptions.slice(0, 50).map(x => `- ${x.note}: ${x.reasons.join("; ")}`) : ["- none"]),
      ...(b.exceptions.length > 50 ? [`- …and ${b.exceptions.length - 50} more (see JSON)`] : []), ``);
  }
  L.push(`## Implementation order (prerequisites first)`, ``, p.order.length ? p.order.map((id, i) => `${i + 1}. Note ${id}`).join("\n") : "_none_", ``);
  L.push(`## Findings`, ``, p.findings.length ? p.findings.map(f => `- **${f.severity.toUpperCase()} ${f.rule}**${f.note ? ` note ${f.note}` : ""}${f.system ? ` @${m(f.system)}` : ""}: ${m(f.message)}`).join("\n") : "- none", ``);
  if (p.suppressed.length) L.push(`Suppressed by unexpired baseline: ${p.suppressed.length}`, ``);
  L.push(`## Sequence by system`, ``, ...p.sequence.map(s => `- **${m(s.system)} (${s.role})**: ${s.notes.join(", ") || "nothing to do"}`), ``);
  L.push(`## Transport plan`, ``, ...p.transports.map(t => `- ${m(t.id)} [${t.component}] ${t.type}: notes ${t.notes.join(", ")}`), ``);
  L.push(`## Manual-step checklist`, ``, ...p.checklist.map(c => `- [ ] (${c.phase}) note ${c.note} — ${c.step} · owner: ${c.owner} · evidence: ${c.evidence}`), ``);
  L.push(`## Test plan`, ``, ...(p.testPlan.length ? p.testPlan.map(t => `- note ${t.note} · ${t.object}: ${t.test}`) : ["- none generated"]), ``);
  L.push(`## Flags`, ``, `- Downtime: ${p.flags.downtime.join(", ") || "none"}`, `- Restart: ${p.flags.restart.join(", ") || "none"}`, `- TCI: ${p.flags.tci.join(", ") || "none"}`, `- Irreversible: ${p.flags.irreversible.join(", ") || "none"}`, ``);
  L.push(`## Rollback plan`, ``, ...p.rollback.map(r => `- ${m(r)}`), ``);
  L.push(`## Input hashes (SHA-256)`, ``, ...Object.entries(p.hashes).map(([k, v]) => `- ${k}: \`${v}\``), ``);
  return L.join("\n");
}
export function renderHtml(p: Plan, anon = false): string {
  const md = renderMarkdown(p, anon);
  const body = md.split("\n").map(l =>
    l.startsWith("# ") ? `<h1>${esc(l.slice(2))}</h1>` : l.startsWith("## ") ? `<h2>${esc(l.slice(3))}</h2>`
    : l.startsWith("- ") ? `<li>${esc(l.slice(2))}</li>` : l.trim() ? `<p>${esc(l)}</p>` : "").join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SAP Note implementation plan — ${p.verdict}</title><style>body{font-family:system-ui,sans-serif;max-width:900px;margin:2rem auto;padding:0 1rem;line-height:1.5}h1{font-size:1.6rem}li{margin:.25rem 0}</style></head><body>${body}</body></html>\n`;
}
export { basename, readdirSync };

// ---- Bulk funnel (v1.1.0): hundreds of notes -> exception-only review ----
const manualType = (step: string) => {
  const s = step.toLowerCase();
  return /customiz|config|table content|number range/.test(s) ? "customizing"
    : /kernel|restart|downtime|database|index|parameter|profile/.test(s) ? "basis-system"
    : /authoriz|role|permission/.test(s) ? "authorization"
    : /test|verify|check result/.test(s) ? "verification"
    : /report|program|run /.test(s) ? "report-run" : "other";
};
export function analyzeBulk(input: Input, cfg: Config = {}, findings: Finding[] = []): BulkAnalysis {
  const seen = new Set<string>(); const unique: NoteMeta[] = []; let duplicatesRemoved = 0;
  for (const n of input.notes) {
    const k = `${n.note}@${n.version ?? ""}`;
    if (seen.has(k)) { duplicatesRemoved++; continue; }
    seen.add(k); unique.push(n);
  }
  const ids = new Set(unique.map(n => n.note));
  const impl = new Set(input.implemented.map(i => `${i.note}@${i.sid}`));
  const systems = input.systems;
  const dev = systems.find(s => s.role === "DEV") ?? systems[0];
  const installed = new Set(systems.flatMap(s => Object.keys(s.components ?? {})));
  const pruned: { note: string; reason: string }[] = [];
  for (const n of unique) {
    const st = (n.status ?? "").toLowerCase();
    let reason: string | undefined;
    if (/obsolete|not relevant|not applicable|cannot be implemented/.test(st)) reason = `status: ${n.status}`;
    else if (/superseded/.test(st) || (n.supersededBy && ids.has(n.supersededBy))) reason = `superseded by ${n.supersededBy ?? "newer note"}`;
    else if (systems.length && systems.every(s => impl.has(`${n.note}@${s.sid}`))) reason = "already implemented in all systems";
    else if (n.includedIn) {
      const [comp, lvl] = n.includedIn.split(":").map(x => x.trim());
      const cur = dev?.components?.[comp], tgt = cfg.targetComponents?.[comp];
      if (cur && cmpVersion(cur, lvl) >= 0) reason = `already included in ${comp} ${lvl} (system at ${cur})`;
      else if (tgt && cmpVersion(tgt, lvl) >= 0) reason = `included in target ${comp} ${tgt} — defer to support package, do not implement note`;
    }
    if (!reason && cfg.usedComponents?.length && n.component && !cfg.usedComponents.includes(n.component))
      reason = `component ${n.component} not in used-components relevance filter`;
    if (!reason && installed.size && n.component && !installed.has(n.component))
      reason = `component ${n.component} not installed in any inventoried system`;
    if (!reason && cfg.usedObjects?.length && n.objects?.length && !n.objects.some(o => cfg.usedObjects!.includes(o)))
      reason = "none of the affected objects are in the used-objects relevance filter";
    if (reason) pruned.push({ note: n.note, reason });
  }
  const prunedIds = new Set(pruned.map(p => p.note));
  const remaining = unique.filter(n => !prunedIds.has(n.note));
  const funnel = [
    { stage: "imported", remaining: input.notes.length, removed: 0 },
    { stage: "deduplicated", remaining: unique.length, removed: duplicatesRemoved },
    { stage: "relevance + superseded/SP + implemented pruning", remaining: remaining.length, removed: pruned.length },
  ];
  // Compatibility matrix: note x system, checked before DEV is touched
  const compatibility: CompatCell[] = [];
  for (const n of unique) for (const sys of systems) {
    if (prunedIds.has(n.note)) { compatibility.push({ note: n.note, system: sys.sid, status: "pruned", reasons: [pruned.find(p => p.note === n.note)!.reason] }); continue; }
    if (impl.has(`${n.note}@${sys.sid}`)) { compatibility.push({ note: n.note, system: sys.sid, status: "implemented", reasons: [] }); continue; }
    const reasons: string[] = []; let blocked = false, unknown = false;
    if (n.kernelMin) {
      if (!sys.kernel) { unknown = true; reasons.push(`kernel unknown, needs >= ${n.kernelMin}`); }
      else if (cmpVersion(sys.kernel, n.kernelMin) < 0) { blocked = true; reasons.push(`kernel ${sys.kernel} < ${n.kernelMin}`); }
    }
    const checkComp = (spec: string | undefined, kind: "min" | "max") => {
      if (!spec) return;
      const [comp, lvl] = spec.split(":").map(x => x.trim());
      const have = sys.components?.[comp];
      if (!have) { unknown = true; reasons.push(`${comp} level unknown (${kind} ${lvl})`); }
      else if (kind === "min" && cmpVersion(have, lvl) < 0) { blocked = true; reasons.push(`${comp} ${have} < ${lvl}`); }
      else if (kind === "max" && cmpVersion(have, lvl) > 0) { blocked = true; reasons.push(`${comp} ${have} > validity max ${lvl} (fix already in SP)`); }
    };
    checkComp(n.componentMin, "min"); checkComp(n.componentMax, "max");
    for (const c of n.conflicts ?? []) if (ids.has(c) && !prunedIds.has(c)) { blocked = true; reasons.push(`conflicts with ${c} in set`); }
    for (const p of n.prerequisites ?? []) if (!ids.has(p) && !input.implemented.some(i => i.note === p)) { blocked = true; reasons.push(`prerequisite ${p} missing`); }
    compatibility.push({ note: n.note, system: sys.sid, status: blocked ? "blocked" : unknown ? "unknown" : "compatible", reasons });
  }
  const compatibilitySummary: Record<string, number> = {};
  for (const c of compatibility) compatibilitySummary[c.status] = (compatibilitySummary[c.status] ?? 0) + 1;
  // Manual activities register, consolidated across all remaining notes
  const reg = new Map<string, ManualActivity>();
  const manualMinutes = cfg.effort?.manualMinutesPerActivity ?? 30;
  for (const n of remaining) {
    const add = (phase: "pre" | "post", step: string) => {
      const type = manualType(step), owner = ownerFor(step, cfg);
      const key = `${phase}|${owner}|${step.trim().toLowerCase().replace(/\s+/g, " ")}`;
      const cur = reg.get(key);
      if (cur) { if (!cur.notes.includes(n.note)) cur.notes.push(n.note); return; }
      reg.set(key, { id: `MA-${reg.size + 1}`, phase, step, type, owner, notes: [n.note],
        blocking: phase === "pre", effortMinutes: manualMinutes });
    };
    for (const s of n.manualPre ?? []) add("pre", s);
    for (const s of n.manualPost ?? []) add("post", s);
  }
  const manualRegister = [...reg.values()].sort((a, b) => a.owner.localeCompare(b.owner) || a.phase.localeCompare(b.phase));
  const manualByOwner: BulkAnalysis["manualByOwner"] = {}; const manualByType: Record<string, number> = {};
  for (const m of manualRegister) {
    const o = manualByOwner[m.owner] ??= { activities: 0, notes: 0, effortHours: 0, blocking: 0 };
    o.activities++; o.notes += m.notes.length; o.effortHours += m.effortMinutes / 60; if (m.blocking) o.blocking++;
    manualByType[m.type] = (manualByType[m.type] ?? 0) + 1;
  }
  // Exceptions: only these need human review
  const devStatus = new Map(compatibility.filter(c => c.system === dev?.sid).map(c => [c.note, c]));
  const exceptions: { note: string; reasons: string[] }[] = [];
  for (const n of remaining) {
    const reasons: string[] = [];
    const cell = devStatus.get(n.note);
    if (cell && cell.status !== "compatible" && cell.status !== "implemented") reasons.push(...cell.reasons);
    const manualCount = (n.manualPre?.length ?? 0) + (n.manualPost?.length ?? 0);
    if (manualCount >= 3) reasons.push(`manual-heavy (${manualCount} steps)`);
    if (n.reversible === false) reasons.push("irreversible");
    if (n.downtime) reasons.push("downtime required");
    if (reasons.length) exceptions.push({ note: n.note, reasons: [...new Set(reasons)] });
  }
  // Waves: bundle compatible notes by component/risk, prerequisites keep topo order inside wave sort
  const { order } = topoOrder(remaining);
  const byId = new Map(remaining.map(n => [n.note, n]));
  const eligible = order.filter(id => { const c = devStatus.get(id); return !c || c.status === "compatible" || c.status === "implemented"; });
  const riskOf = (n: NoteMeta) => n.downtime || n.reversible === false ? "high" : (n.manualPre?.length || n.manualPost?.length || n.tci || n.restart) ? "medium" : "low";
  const sorted = [...eligible].sort((a, b) => {
    const na = byId.get(a)!, nb = byId.get(b)!;
    const rank=(r:string)=>({high:0,medium:1,low:2} as any)[r]; return rank(riskOf(na))-rank(riskOf(nb)) || (na.component ?? "").localeCompare(nb.component ?? "")
      || order.indexOf(a) - order.indexOf(b);
  });
  const waveSize = Math.max(1, cfg.waveSize ?? 25);
  const waves: Wave[] = [];
  for (let i = 0; i < sorted.length; i += waveSize) {
    const ns = sorted.slice(i, i + waveSize);
    const manual = manualRegister.filter(m => m.notes.some(x => ns.includes(x))).length;
    waves.push({ id: `WAVE-${waves.length + 1}`, notes: ns,
      components: [...new Set(ns.map(id => byId.get(id)!.component ?? "UNKNOWN"))].sort(),
      risk: ns.some(id => riskOf(byId.get(id)!) === "high") ? "high" : ns.some(id => riskOf(byId.get(id)!) === "medium") ? "medium" : "low",
      manualActivities: manual, tciCandidates: ns.filter(id => byId.get(id)!.tci),
      effortHours: Math.round(((cfg.effort?.waveOverheadMinutes ?? 60) + ns.length * (cfg.effort?.batchMinutesPerNote ?? 5) + manual * manualMinutes) / 60 * 10) / 10 });
  }
  const reviewMin = cfg.effort?.reviewMinutesPerNote ?? 30;
  const rawManual = remaining.reduce((a, n) => a + (n.manualPre?.length ?? 0) + (n.manualPost?.length ?? 0), 0);
  const oneByOne = (unique.length * reviewMin + rawManual * manualMinutes) / 60;
  const funnelHours = (exceptions.length * reviewMin + waves.length * (cfg.effort?.waveOverheadMinutes ?? 60)
    + eligible.length * (cfg.effort?.batchMinutesPerNote ?? 5) + manualRegister.length * manualMinutes) / 60;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    totalImported: input.notes.length, duplicatesRemoved, uniqueNotes: unique.length, pruned, funnel,
    compatibility, compatibilitySummary, manualRegister, manualByOwner, manualByType, waves, exceptions,
    executive: {
      total: unique.length, ready: eligible.length,
      blocked: remaining.filter(n => devStatus.get(n.note)?.status === "blocked").length,
      unknown: remaining.filter(n => devStatus.get(n.note)?.status === "unknown").length,
      manualHeavy: remaining.filter(n => (n.manualPre?.length ?? 0) + (n.manualPost?.length ?? 0) >= 3).length,
      pruned: pruned.length, waves: waves.length,
      estimatedHoursOneByOne: r1(oneByOne), estimatedHoursFunnel: r1(funnelHours),
      estimatedHoursSaved: r1(Math.max(0, oneByOne - funnelHours)),
      estimateNote: `Estimate only: ${reviewMin} min human review/note one-by-one vs exception-only review + ${cfg.effort?.batchMinutesPerNote ?? 5} min/note batch handling + wave overhead; manual effort ${manualMinutes} min/consolidated activity. Tune via config.effort. Not a measured saving.`,
    },
  };
}
export function renderManualCsv(p: Plan): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = [["id", "phase", "type", "owner", "blocking", "effort_minutes", "notes", "step", "done", "evidence"].join(",")];
  for (const m of p.bulk?.manualRegister ?? [])
    rows.push([m.id, m.phase, m.type, m.owner, String(m.blocking), String(m.effortMinutes), q(m.notes.join(";")), q(m.step), "", ""].join(","));
  return rows.join("\n") + "\n";
}
