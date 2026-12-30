import { createHash } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, basename } from "node:path";

export const VERSION = "1.3.0";
export type Severity = "critical" | "high" | "medium" | "low";
export interface NoteMeta {
  note: string; version?: string; title?: string; component?: string; priority?: string;
  prerequisites?: string[]; conflicts?: string[]; supersedes?: string[];
  correctionInstructions?: number; manualPre?: string[]; manualPost?: string[];
  objects?: string[]; kernelMin?: string; componentMin?: string;
  downtime?: boolean; restart?: boolean; tci?: boolean; reversible?: boolean;
  status?: string; supersededBy?: string; includedIn?: string; componentMax?: string; category?: string;
  /** "none" | "required" | "unknown". Missing is treated as unknown. */
  manualActivityStatus?: string;
  /** "applicable" | "not-applicable" | "unknown" (SNOTE applicability check). Missing is unknown. */
  snoteApplicability?: string;
  lockedObjects?: string[]; objectLockStatus?: string;
  /** TCI package downloaded/ready for SPAM. A TCI note without this is not an automatic candidate. */
  tciReady?: boolean;
  /** Explicit human-reviewed system scope for globally supplied note metadata. */
  reviewedSystems?: string[];
  prerequisitesReviewed?: boolean;
  /** Imported status evidence is per system, never treated as global. */
  systemEvidence?: Record<string, { status?: string; applicability?: string; manualActivityStatus?: string }>;

}
export interface SystemInfo { sid: string; role: string; kernel?: string; components?: Record<string, string>; inventoryComplete?: boolean; }
export interface Implemented { note: string; sid: string; version?: string; status?: "complete" | "obsolete"; }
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
export interface CompatCell { note: string; version?: string; system: string; status: "compatible"|"blocked"|"unknown"|"implemented"|"included"|"pruned"; reasons: string[]; }
export interface ManualActivity { id: string; phase: "pre"|"post"; step: string; type: string; owner: string; notes: string[]; blocking: boolean; effortMinutes: number; system: string; transportable: boolean; }
export interface Wave { id: string; notes: string[]; components: string[]; risk: string; manualActivities: number; tciCandidates: string[]; effortHours: number; }
export interface BulkAnalysis {
  totalImported: number; duplicatesRemoved: number; uniqueNotes: number;
  pruned: { note: string; version?: string; reason: string }[];
  /** DEV native SNOTE Batch Processing candidates only (see automaticExclusions for the rest). */
  automaticCandidates: string[];
  /** Potentially eligible subset when whole-plan safety gate is held; never execute. */
  reviewCandidates?: string[]; reviewWaves?: Wave[];
  automaticExclusions: { note: string; version?: string; reasons: string[] }[]; funnel: { stage: string; remaining: number; removed: number }[];
  compatibility: CompatCell[]; compatibilitySummary: Record<string, number>;
  manualRegister: ManualActivity[]; manualByOwner: Record<string, { activities: number; notes: number; effortHours: number; blocking: number }>;
  manualByType: Record<string, number>;
  waves: Wave[]; exceptions: { note: string; version?: string; reasons: string[] }[];
  executive: { total: number; ready: number; blocked: number; unknown: number; manualHeavy: number; pruned: number; waves: number;
    estimatedHoursOneByOne: number | null; estimatedHoursFunnel: number | null; estimatedHoursSaved: number; estimateNote: string };
}
export interface Input { notes: NoteMeta[]; systems: SystemInfo[]; implemented: Implemented[]; hashes: Record<string, string>; missing: string[]; issues?: string[]; }
export interface Config { baseline?: { rule: string; note?: string; expires: string; reason: string }[]; owners?: Record<string, string>;
  usedComponents?: string[]; usedObjects?: string[]; targetComponents?: Record<string, string>;
  targetComponentsBySystem?: Record<string, Record<string, string>>; waveSize?: number;
  effort?: { reviewMinutesPerNote?: number; batchMinutesPerNote?: number; waveOverheadMinutes?: number; manualMinutesPerActivity?: number }; }

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const anonymise = (s: string) => "anon-" + sha("sap-note-workbench:" + s).slice(0, 10);

/** Prerequisite spec: "3001001" or exact-version "3001001:3" (also "3001001@3"). */
export function parsePrerequisite(spec: string): { note: string; version?: string } {
  const m = String(spec).trim().match(/^(.+?)(?:[:@]v?([^:@]+))?$/);
  return { note: m?.[1]?.trim() ?? String(spec), version: m?.[2]?.trim() || undefined };
}
const noteKey = (n: NoteMeta) => `${n.note}@${n.version ?? ""}`;
/** Completion evidence counts only for the exact note version in the exact system. */
export function implementedExact(input: Input, note: string, sid: string, version?: string): boolean {
  if (!version) return false;
  return input.implemented.some(i => i.status !== "obsolete" && i.note === note && i.sid === sid && i.version !== undefined && String(i.version) === String(version));
}
const implementedAnywhere = (input: Input, note: string) => input.implemented.filter(i => i.note === note);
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
  if(q) throw new Error("Unterminated quoted field");
  if (cell || cur.length) { cur.push(cell); if (cur.some(x => x.trim())) rows.push(cur); }
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ""));
  if(new Set(head).size!==head.length||rows.slice(1).some(r=>r.length!==head.length))throw new Error("Duplicate header or malformed CSV row");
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
    manualActivityStatus: r.manualactivitystatus ?? r.manualstatus ?? (r.manualactivity === undefined ? undefined : /^(true|yes|y|1|x|required)$/i.test(String(r.manualactivity)) ? "required" : /^(false|no|n|0|none|not required)$/i.test(String(r.manualactivity)) ? "none" : "unknown"),
    snoteApplicability: r.snoteapplicability ?? r.applicability ?? (r.snoteapplicable === undefined ? undefined : bool(r.snoteapplicable) ? "applicable" : "not-applicable"),
    lockedObjects: list(r.lockedobjects), objectLockStatus: r.objectlockstatus ?? r.lockstatus ? String(r.objectlockstatus ?? r.lockstatus) : undefined,
    reviewedSystems: r.reviewedsystems === undefined ? undefined : list(r.reviewedsystems),
    prerequisitesReviewed: r.prerequisitesreviewed === undefined ? undefined : bool(r.prerequisitesreviewed),
    systemEvidence: r.systemevidence && typeof r.systemevidence === "object" ? r.systemevidence : undefined,
    tciReady: r.tciready === undefined ? undefined : bool(r.tciready),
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
  if (sj) {systems = JSON.parse(sj);if(!Array.isArray(systems))throw new Error("systems.json must be an array");}
  else if (sc) systems = parseCsv(sc).map(r => ({
    sid: r.sid || r.system || "", role: (r.role || "").toUpperCase(), kernel: r.kernel || undefined,
    inventoryComplete: bool(r.inventorycomplete), components: Object.fromEntries(list(r.components).map(c => { const [k, v] = c.split(":"); return [k.trim(), (v || "").trim()]; })),
  }));
  else missing.push("systems.json|systems.csv");
  let implemented: Implemented[] = [];
  const ic = read(["implemented.csv"]); const ij = ic ? null : read(["implemented.json"]);
  if (ic) implemented = parseCsv(ic).map(r => ({ note: r.note, sid: r.sid || r.system, version: r.version || undefined, status: r.status === "obsolete" ? "obsolete" : r.status === "complete" ? "complete" : undefined }));
  else if (ij) {implemented = JSON.parse(ij);if(!Array.isArray(implemented))throw new Error("implemented.json must be an array");}
  const issues: string[] = [];
  // Bind import provenance and policy config to the plan input hashes.
  const ir = read(["import-report.json"]); read(["config.json"]);
  if (ir) {
    const report = JSON.parse(ir);
    if (!Array.isArray(report.blockingIssues)) issues.push("Legacy or incomplete import report lacks validation status");
    else issues.push(...report.blockingIssues.map(String));
    if (Array.isArray(report.files)) for (const f of report.files)
      if (typeof f.file === "string" && /^[a-f0-9]{64}$/.test(f.sha256)) hashes["export:" + f.file] = f.sha256;
  }
  return { notes, systems, implemented, hashes, missing, issues };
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
const validVersionLevel = (v: unknown): v is string => typeof v === "string" && /^\d+[A-Z]?(?:[./_-]\d+)*$/i.test(v);
const comparableLevel = (a: unknown, b: unknown): a is string => validVersionLevel(a) && validVersionLevel(b) &&
  (!/[a-z]/i.test(a) && !/[a-z]/i.test(b) || a.split(/[./_-]/)[0].toUpperCase() === b.split(/[./_-]/)[0].toUpperCase());
export function cmpVersion(a: string, b: string): number {
  if (!comparableLevel(a,b)) throw new Error("incomparable or malformed version levels");
  const pa = a.split(/[./_-]/).map(x => parseInt(x, 10)), pb = b.split(/[./_-]/).map(x => parseInt(x, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}
const atLeast = (a: unknown,b: unknown) => comparableLevel(a,b) && cmpVersion(a,b as string)>=0;
const versionRank = (a: NoteMeta,b: NoteMeta) => /^\d+$/.test(a.version??"") && /^\d+$/.test(b.version??"") ? Number(b.version)-Number(a.version) : 0;
const scoped = (n: NoteMeta, sid: string): NoteMeta => {
  const e = n.systemEvidence?.[sid];
  const reviewed = n.reviewedSystems?.includes(sid) === true;
  return { ...n, status: e?.status ?? (reviewed ? n.status : undefined), snoteApplicability: e?.applicability ?? (reviewed ? n.snoteApplicability : undefined), manualActivityStatus: e?.manualActivityStatus ?? (reviewed ? n.manualActivityStatus : undefined) };
};
function inputProblems(input: Input, cfg: Config): string[] {
  const issues = [...(input.issues ?? [])];
  if (!input.notes.length) issues.push("No usable candidate notes; an empty list is not proof of completion");
  if (!input.systems.length || !["DEV","QAS","PRD"].every(r => input.systems.some(s=>s.role===r))) issues.push("DEV/QAS/PRD scope incomplete");
  if (input.systems.filter(s=>s.role==="DEV").length!==1) issues.push("Exactly one DEV system is required for a wave");
  const seenSid = new Set<string>();
  for (const s of input.systems) {
    if (!/^[A-Z][A-Z0-9]{2}$/.test(s.sid) || !["DEV","QAS","PRD"].includes(s.role) || seenSid.has(s.sid)) issues.push("Invalid, duplicate, or unclassified system: "+s.sid);
    seenSid.add(s.sid);
    if (s.kernel!==undefined && !validVersionLevel(s.kernel)) issues.push("Malformed kernel level: "+s.sid);
    for (const [c,v] of Object.entries(s.components??{})) if (!validVersionLevel(v)) issues.push("Malformed component level: "+s.sid+"/"+c);
  }
  const seenNote = new Map<string,string>();
  const versions=new Map<string,Set<string>>();
  for (const n of input.notes) {
    if (!/^\d+$/.test(n.note) || !/^\d+$/.test(n.version??"")) issues.push("Missing/invalid note or exact version: "+n.note);
    const k=noteKey(n);
    const full=JSON.stringify(n);
    if (seenNote.has(k) && seenNote.get(k)!==full) issues.push("Contradictory duplicate metadata: "+k);
    seenNote.set(k,full);
    const vs=versions.get(n.note)??new Set<string>(); vs.add(n.version??""); versions.set(n.note,vs);
    for (const spec of [n.componentMin,n.componentMax,n.includedIn]) if (spec!==undefined && !/^[A-Z0-9_]+:\d+[A-Z]?(?:[./_-]\d+)*$/i.test(spec)) issues.push("Malformed component constraint: "+n.note);
    if (n.kernelMin!==undefined && !validVersionLevel(n.kernelMin)) issues.push("Malformed kernel constraint: "+n.note);
    if (n.correctionInstructions!==undefined && (!Number.isInteger(n.correctionInstructions)||n.correctionInstructions<0)) issues.push("Invalid correction count: "+n.note);
  }
  for(const [id,vs] of versions) if(vs.size>1) issues.push("Multiple note versions in one plan: "+id);
  for(const i of input.implemented) if(!seenSid.has(i.sid)||!/^\d+$/.test(i.note)||!i.version||!/^\d+$/.test(i.version)) issues.push("Incomplete implementation evidence: "+i.note+"@"+i.sid);
  if(cfg.waveSize!==undefined && (!Number.isSafeInteger(cfg.waveSize)||cfg.waveSize<1||cfg.waveSize>1000)) issues.push("Invalid wave size");
  for(const v of Object.values(cfg.effort??{})) if(!Number.isFinite(v)||v<0) issues.push("Invalid effort estimate parameter");
  return [...new Set(issues)];
}
export function topoOrder(notes: NoteMeta[]): { order: string[]; cycle: string[] } {
  const ids = new Set(notes.map(n => n.note));
  const indeg = new Map<string, number>(), adj = new Map<string, string[]>();
  for (const n of notes) { indeg.set(n.note, 0); adj.set(n.note, []); }
  for (const n of notes) for (const spec of n.prerequisites ?? []) { const p = parsePrerequisite(spec).note; if (ids.has(p)) {
    adj.get(p)!.push(n.note); indeg.set(n.note, indeg.get(n.note)! + 1);
  } }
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
export function manualStatus(n: NoteMeta): "none" | "required" | "unknown" {
  if ((n.manualPre?.length ?? 0) + (n.manualPost?.length ?? 0) > 0) return "required";
  const v = String(n.manualActivityStatus ?? "").trim().toLowerCase();
  if (["none", "no", "false", "not-required", "not required"].includes(v)) return "none";
  if (["required", "yes", "true", "manual"].includes(v)) return "required";
  return "unknown";
}
export function applicabilityStatus(n: NoteMeta): "applicable" | "not-applicable" | "unknown" {
  const v = String(n.snoteApplicability ?? "").trim().toLowerCase();
  if (["applicable", "yes", "true", "can-be-implemented", "can be implemented"].includes(v)) return "applicable";
  if (["not-applicable", "not applicable", "no", "false", "cannot-be-implemented", "cannot be implemented"].includes(v)) return "not-applicable";
  return "unknown";
}
const isObsolete = (n: NoteMeta) => /obsolete/.test((n.status ?? "").toLowerCase()) || Object.values(n.systemEvidence??{}).some(e=>/obsolete version implemented/i.test(e.status??""));
/** Reasons a note must not enter a native SNOTE Batch Processing wave (prerequisite transitivity added by caller). */
export function automaticExclusionReasons(n: NoteMeta): string[] {
  const reasons: string[] = [];
  const ms = manualStatus(n);
  if (ms === "required") reasons.push("manual activity required — process/confirm manually in SNOTE, not an automatic candidate");
  else if (ms === "unknown") reasons.push("manual activity status unknown — not an automatic candidate");
  const ap = applicabilityStatus(n);
  if (ap === "not-applicable") reasons.push("SNOTE applicability: not applicable");
  else if (ap === "unknown") reasons.push("SNOTE applicability missing/unknown — not an automatic candidate");
  else if (!n.tci && !(n.correctionInstructions && n.correctionInstructions > 0))
    reasons.push("no correction instructions recorded — SNOTE applicability cannot be proved");
  if (!n.prerequisitesReviewed) reasons.push("Prerequisites not explicitly reviewed");
  if (!/^\d+$/.test(n.version??"")) reasons.push("Exact note version missing");
  const locked = n.lockedObjects ?? [];
  if (locked.length) reasons.push(`locked object(s): ${locked.join(", ")}`);
  else if (!["clear","unlocked","none"].includes(String(n.objectLockStatus ?? "").toLowerCase()))
    reasons.push(`object lock status unknown/unconfirmed: ${n.objectLockStatus??"missing"}`);
  if (n.tci && n.tciReady !== true) reasons.push("TCI package not ready (tciReady is not true) — SPAM import cannot be assumed");
  return reasons;
}
/**
 * Transportable manual steps are done once in DEV and travel with the transport.
 * Everything else must be repeated per system and is never consolidated across systems.
 * Explicit [transportable] / [nontransportable] markers in the step text win.
 */
export function isTransportableStep(step: string): boolean {
  const s = step.toLowerCase();
  if (/non-?transportable|per system|each system|in every system|local(?:ly)? only/.test(s)) return false;
  if (/\[transportable\]|transportable/.test(s)) return true;
  if (/number range|restart|kernel|profile parameter|database|index|run report|run program|execute report|verify|check result|background job|batch job|sm\d|system copy|client (?:copy|open|closed)/.test(s)) return false;
  // Text keywords cannot prove transportability; only explicit reviewed marker can.
  return false; // conservative: unknown steps repeat per system
}
export function plan(input: Input, asOf = "2026-12-30", cfg: Config = {}): Plan {
  const findings: Finding[] = []; const notes = input.notes;
  const issues = inputProblems(input,cfg);
  const bulk = analyzeBulk(input, cfg);
  const prunedKeys = new Set(bulk.pruned.map(x => `${x.note}@${x.version ?? ""}`));
  const seenKeys = new Set<string>(); const unique: NoteMeta[] = [];
  for (const n of notes) { const k = noteKey(n); if (!seenKeys.has(k)) { seenKeys.add(k); unique.push(n); } }
  const remaining = unique.filter(n => !prunedKeys.has(noteKey(n)));
  const obsoleteImpl = (n: NoteMeta) => isObsolete(n) && implementedAnywhere(input, n.note).length > 0;
  const actionable = remaining.filter(n => !obsoleteImpl(n));
  const byId = new Map<string, NoteMeta>();
  for (const n of [...actionable].sort(versionRank))
    if (!byId.has(n.note)) byId.set(n.note, n);
  const roleRank = (r: string) => ({ DEV: 0, QAS: 1, PRD: 2 } as any)[r] ?? 1;
  const systems = [...input.systems].sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.sid.localeCompare(b.sid));
  const devSys = systems.find(s => s.role === "DEV");
  const dev = devSys?.sid ?? "DEV";
  const includedHere = (n: NoteMeta, sys: SystemInfo) => {
    if (!n.includedIn) return false;
    const [comp, lvl] = n.includedIn.split(":").map(x => x.trim());
    const cur = sys.components?.[comp];
    return atLeast(cur,lvl);
  };
  if (input.missing.length) findings.push({ rule: "NW000", severity: "critical", message: `Missing input: ${input.missing.join(", ")} — plan is INCOMPLETE, never assume OK` });
  const dup = notes.map(n => noteKey(n)).filter((v, i, a) => a.indexOf(v) !== i);
  for (const d of new Set(dup)) findings.push({ rule: "NW001", severity: "high", note: d.split("@")[0], message: `Duplicate note metadata for ${d}` });
  for (const n of remaining) {
    if (obsoleteImpl(n)) {
      const where = implementedAnywhere(input, n.note).map(i => `${i.sid}${i.version ? " v" + i.version : " (version unknown)"}`).join(", ");
      findings.push({ rule: "NW019", severity: "high", note: n.note, message: `Obsolete version ${n.version ?? "unknown"} is implemented in ${where} — NOT pruned; explicit disposition required (update/de-implement/risk-accept)` });
      continue;
    }
    for (const spec of n.prerequisites ?? []) {
      const pre = parsePrerequisite(spec);
      const cand = byId.get(pre.note);
      const required = pre.version ?? cand?.version ?? unique.find(x => x.note === pre.note)?.version;
      const inPlanExact = cand !== undefined && required !== undefined && cand.version === required;
      const doneDev = required !== undefined && devSys !== undefined &&
        (implementedExact(input, pre.note, devSys.sid, required) ||
          unique.some(x => x.note === pre.note && x.version === required && includedHere(x, devSys)));
      if (!inPlanExact && !doneDev)
        findings.push({ rule: "NW002", severity: "critical", note: n.note,
          message: required
            ? `Prerequisite ${pre.note} version ${required} neither in plan at exact version nor implemented in DEV (${dev}) at exact version — completion in another system/version does not count`
            : `Prerequisite ${pre.note} version not specified — exact-version completion in DEV (${dev}) cannot be proved` });
    }
    for (const c of n.conflicts ?? []) if (remaining.some(x => x.note === c))
      findings.push({ rule: "NW003", severity: "critical", note: n.note, message: `Conflicts with ${c}, which is also in the plan` });
    for (const s2 of n.supersedes ?? []) if (remaining.some(x => x.note === s2))
      findings.push({ rule: "NW004", severity: "high", note: n.note, message: `Supersedes ${s2} — remove ${s2} from the plan` });
    if (!n.component) findings.push({ rule: "NW005", severity: "medium", note: n.note, message: "No component in metadata — applicability cannot be proved" });
    if (applicabilityStatus(n) !== "applicable" || (n.correctionInstructions === undefined && !n.tci && !(n.manualPre?.length || n.manualPost?.length)))
      findings.push({ rule: "NW006", severity: "medium", note: n.note, message: `SNOTE applicability ${applicabilityStatus(n)} or correction metadata incomplete — excluded from automatic candidates` });
    if (n.reversible === false) findings.push({ rule: "NW007", severity: "high", note: n.note, message: "Marked irreversible — rollback is restore/forward-fix only" });
    if (n.downtime) findings.push({ rule: "NW008", severity: "high", note: n.note, message: "Requires downtime — schedule a maintenance window" });
    if (n.restart) findings.push({ rule: "NW009", severity: "medium", note: n.note, message: "Requires system restart after implementation" });
    if (n.tci) findings.push({ rule: "NW010", severity: "medium", note: n.note, message: "TCI note — SPAM import of the TCI package precedes SNOTE implementation" });
    if (n.tci && n.tciReady !== true) findings.push({ rule: "NW024", severity: "high", note: n.note, message: "TCI package not ready (tciReady is not true) — excluded from automatic candidates" });
    if ((n.lockedObjects?.length ?? 0) > 0) findings.push({ rule: "NW023", severity: "high", note: n.note, message: `Locked object(s): ${n.lockedObjects!.join(", ")} — excluded from automatic candidates` });
  }
  const { order, cycle } = topoOrder([...byId.values()]);
  if (cycle.length) findings.push({ rule: "NW011", severity: "critical", message: `Prerequisite cycle: ${cycle.join(", ")}` });
  if (!devSys) findings.push({ rule: "NW012", severity: "critical", message: "No DEV system in inventory — SNOTE implementation must start in DEV, never QAS/PRD" });
  for (const sys of systems) for (const id of order) {
    const n = byId.get(id)!;
    // Per-system completion: exact implemented version or SP inclusion in THIS system only.
    if (implementedExact(input, id, sys.sid, n.version) || includedHere(n, sys)) continue;
    if (n.kernelMin && comparableLevel(sys.kernel,n.kernelMin) && cmpVersion(sys.kernel, n.kernelMin) < 0)
      findings.push({ rule: "NW013", severity: "critical", note: id, system: sys.sid, message: `Kernel ${sys.kernel} below minimum ${n.kernelMin}` });
    if (n.kernelMin && !comparableLevel(sys.kernel,n.kernelMin))
      findings.push({ rule: "NW014", severity: "high", note: id, system: sys.sid, message: `Kernel unknown, note needs >= ${n.kernelMin} — UNKNOWN, not OK` });
    if (n.componentMin) {
      const [comp, min] = n.componentMin.split(":").map(s => s.trim());
      const have = sys.components?.[comp];
      if (!comparableLevel(have,min)) findings.push({ rule: "NW015", severity: "high", note: id, system: sys.sid, message: `Component ${comp} level unknown, note needs >= ${min}` });
      else if (cmpVersion(have, min) < 0) findings.push({ rule: "NW016", severity: "critical", note: id, system: sys.sid, message: `${comp} ${have} below minimum ${min}` });
    }
  }
  const objOwner = new Map<string, string>();
  for (const id of order) for (const o of byId.get(id)!.objects ?? []) {
    const prev = objOwner.get(o);
    if (prev && prev !== id) findings.push({ rule: "NW017", severity: "medium", note: id, message: `Object ${o} also touched by ${prev} — implement in plan order, retest both` });
    objOwner.set(o, id);
  }
  const sequence = systems.map(sys => ({
    system: sys.sid, role: sys.role,
    notes: order.filter(id => !implementedExact(input, id, sys.sid, byId.get(id)!.version) && !includedHere(byId.get(id)!, sys)),
  }));
  const compGroups = new Map<string, string[]>();
  for (const id of order) { const c = byId.get(id)!.component ?? "UNKNOWN"; compGroups.set(c, [...(compGroups.get(c) ?? []), id]); }
  const transports = [...compGroups.entries()].sort().map(([component, ns], i) => ({
    id: `${dev}K9${String(10000 + i * 10).slice(1)}`, component, notes: ns,
    type: ns.some(id => byId.get(id)!.tci) ? "workbench + TCI (SPAM first)" : "workbench",
  }));
  const checklist: ChecklistItem[] = [];
  const otherSystems = systems.filter(s => s.sid !== dev);
  for (const id of order) {
    const n = byId.get(id)!;
    const manual = (phase: string, step: string) => {
      checklist.push({ phase: `${phase} (${dev})`, note: id, step, owner: ownerFor(step, cfg),
        evidence: isTransportableStep(step) ? "screenshot/log + transport entry (transportable)" : "screenshot/log per system (nontransportable)" });
      if (!isTransportableStep(step)) for (const sys of otherSystems)
        checklist.push({ phase: `${phase} (${sys.sid})`, note: id, step: `${step} [repeat in ${sys.sid}: nontransportable, never consolidated across systems]`,
          owner: ownerFor(step, cfg), evidence: `screenshot/log in ${sys.sid}` });
    };
    for (const s of n.manualPre ?? []) manual("pre-implementation", s);
    if (n.tci) checklist.push({ phase: `pre-implementation (${dev})`, note: id,
      step: n.tciReady === true ? "Import ready TCI package via SPAM, then implement in SNOTE" : "TCI package NOT ready — obtain/verify TCI package first; do not batch",
      owner: cfg.owners?.basis ?? "basis", evidence: "SPAM log" });
    const automatic = bulk.automaticCandidates.includes(id);
    const devDone = devSys && (implementedExact(input,id,devSys.sid,n.version)||includedHere(n,devSys));
    checklist.push({ phase: `implementation (${dev})`, note: id,
      step: devDone ? "Do not re-implement in DEV; review onward transport and exact version evidence" : automatic
        ? `Implement via native SNOTE Batch Processing in ${dev} (wave candidate), assign transport, review object changes`
        : `Implement individually in SNOTE in ${dev} (not an automatic candidate — see exceptions), assign transport, review object changes`,
      owner: cfg.owners?.basis ?? "basis", evidence: "SNOTE status + transport" });
    for (const s of n.manualPost ?? []) manual("post-implementation", s);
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
    ...order.filter(id => byId.get(id)!.reversible === true).map(id => `Note ${id}: de-implement via SNOTE reset in DEV, transport the reset through QAS/PRD in reverse order.`),
    ...order.filter(id => byId.get(id)!.reversible === undefined).map(id=>`Note ${id}: HOLD — reversibility unknown; verify rollback with SAP and change owner.`),
    ...order.filter(id => byId.get(id)!.reversible === false).map(id => `Note ${id}: IRREVERSIBLE — rollback is system restore or forward-fix note only; get explicit approval.`),
    "Manual steps: reverse customizing/table-content changes from recorded before-values in the checklist evidence; nontransportable steps must be reversed per system.",
    "If PRD import fails mid-sequence: stop, do not import later transports, assess with sap-import-guard before retrying.",
  ];
  for (const issue of issues) findings.push({rule:"NW025",severity:"critical",message:issue});
  for (const c of bulk.compatibility) {
    if (c.status==="blocked") findings.push({rule:"NW026",severity:"critical",note:c.note,system:c.system,message:c.reasons.join("; ")});
    if (c.status==="unknown") findings.push({rule:"NW027",severity:"high",note:c.note,system:c.system,message:c.reasons.join("; ")});
  }
  for (const e of bulk.automaticExclusions) {
    if(e.reasons.some(r=>/unknown|missing|not explicitly reviewed|incomplete/i.test(r))) findings.push({rule:"NW028",severity:"high",note:e.note,message:e.reasons.join("; ")});
    else if(e.reasons.some(r=>!/already (implemented|included) in DEV/.test(r))) findings.push({rule:"NW029",severity:"medium",note:e.note,message:e.reasons.join("; ")});
  }
  const suppressed: Finding[] = [];
  const active = findings.filter(f => {
    const b = (cfg.baseline ?? []).find(x => x.rule === f.rule && (!x.note || x.note === f.note));
    if (b && f.severity !== "critical" && !["NW025","NW026","NW027","NW028"].includes(f.rule) && Date.parse(b.expires) >= Date.parse(asOf)) { suppressed.push(f); return false; }
    if (b) f.message += ` (baseline expired ${b.expires} — re-fired)`;
    return true;
  });
  const verdict = input.missing.length || issues.length ? "INCOMPLETE"
    : active.some(f=>f.severity==="critical") ? "NO-GO"
    : bulk.compatibility.some(c=>c.status==="unknown") || bulk.automaticExclusions.some(e=>e.reasons.some(r=>/unknown|missing|not explicitly reviewed/i.test(r))) ? "INCOMPLETE"
    : active.some(f => f.severity === "high" || f.severity === "medium") ? "GO-WITH-CAUTION" : "GO";
  if(verdict==="INCOMPLETE"||verdict==="NO-GO"){
    bulk.reviewCandidates=[...new Set([...(bulk.reviewCandidates??[]),...bulk.automaticCandidates])];
    bulk.reviewWaves=[...(bulk.reviewWaves??[]),...bulk.waves];
    bulk.automaticCandidates=[];bulk.waves=[];bulk.executive.ready=0;bulk.executive.waves=0;bulk.executive.estimatedHoursSaved=0;bulk.executive.estimatedHoursOneByOne=null;bulk.executive.estimatedHoursFunnel=null;
  }
  return {
    verdict, asOf, order, findings: active,
    sequence: verdict==="GO" || verdict==="GO-WITH-CAUTION" ? sequence : sequence.map(s=>({...s,notes:[]})),
    transports: verdict==="GO" || verdict==="GO-WITH-CAUTION" ? transports : [],
    checklist: checklist.map(c=>verdict==="NO-GO"||verdict==="INCOMPLETE" ? {...c,step:"HOLD — unapproved draft: "+c.step} : c.phase.startsWith("implementation") && !c.step.startsWith("Do not re-implement") && !bulk.automaticCandidates.includes(c.note) ? {...c,step:"HOLD — review evidence and confirm applicable state in SNOTE before any implementation"} : c),
    testPlan, rollback,
    flags: {
      downtime: order.filter(id => byId.get(id)!.downtime), restart: order.filter(id => byId.get(id)!.restart),
      tci: order.filter(id => byId.get(id)!.tci), irreversible: order.filter(id => byId.get(id)!.reversible === false),
    },
    hashes: input.hashes, suppressed, bulk,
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
      `- Notes: ${e.total} unique (${b.totalImported} imported, ${b.duplicatesRemoved} duplicates removed) · automatic candidates for native SNOTE Batch Processing: ${e.ready} · blocked: ${e.blocked} · unknown compatibility: ${e.unknown} · manual-heavy: ${e.manualHeavy} · pruned: ${e.pruned} · waves: ${e.waves}`,
      e.estimatedHoursOneByOne===null?"- Effort estimate withheld: whole-plan review is held; no measured savings.":`- Estimated effort: ${e.estimatedHoursOneByOne}h one-by-one vs ${e.estimatedHoursFunnel}h funnel (saved ~${e.estimatedHoursSaved}h). ${e.estimateNote}`, ``);
    L.push(`## Funnel`, ``, ...b.funnel.map(f => `- ${f.stage}: ${f.remaining} remaining (${f.removed} removed)`), ``);
    if (b.pruned.length) L.push(`### Pruned (no human review needed)`, ``,
      ...b.pruned.slice(0, 50).map(x => `- ${x.note}${x.version ? " v" + x.version : ""}: ${x.reason}`),
      ...(b.pruned.length > 50 ? [`- …and ${b.pruned.length - 50} more (see JSON)`] : []), ``);
    L.push(`## Compatibility matrix summary (note x system, pre-DEV check)`, ``,
      ...Object.entries(b.compatibilitySummary).sort().map(([k, v]) => `- ${k}: ${v} cells`), ``);
    L.push(`## Waves for native SNOTE Batch Processing (topological order preserved; this tool prepares waves, SNOTE implements — it is not a replacement engine)`, ``,
      ...(b.waves.length ? b.waves.map(w => `- **${w.id}** risk=${w.risk} components=${w.components.join(",")} notes=${w.notes.length} manual=${w.manualActivities} tci=${w.tciCandidates.length} est=${w.effortHours}h: ${w.notes.join(", ")}`) : ["- none"]), ``);
    L.push(`## Manual activities register (explicitly transportable in DEV; otherwise per note and system; no unproved cross-note consolidation)`, ``,
      ...Object.entries(b.manualByOwner).sort().map(([o, v]) => `- owner ${o}: ${v.activities} activities (${v.blocking} blocking), ${v.notes} note-links, ~${Math.round(v.effortHours * 10) / 10}h`),
      ``, ...b.manualRegister.slice(0, 100).map(m => `- [ ] ${m.id} (${m.phase}${m.blocking ? ", blocking" : ""}, ${m.system}, ${m.transportable ? "transportable" : "nontransportable"}) ${m.step} · owner: ${m.owner} · type: ${m.type} · notes: ${m.notes.join(", ")}`),
      ...(b.manualRegister.length > 100 ? [`- …and ${b.manualRegister.length - 100} more (see manual checklist CSV/JSON)`] : []), ``);
    L.push(`## Exceptions — human review only for these`, ``,
      ...(b.exceptions.length ? b.exceptions.slice(0, 50).map(x => `- ${x.note}${x.version ? " v" + x.version : ""}: ${x.reasons.join("; ")}`) : ["- none"]),
      ...(b.exceptions.length > 50 ? [`- …and ${b.exceptions.length - 50} more (see JSON)`] : []), ``);
  }
  if(p.bulk.reviewCandidates?.length)L.push(`## HELD review-only candidate subset (${p.bulk.reviewCandidates.length})`, "", "This subset is not an automatic wave and must not be executed until the whole-plan evidence gate passes.", "");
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
  void findings;
  const seen = new Set<string>(); const unique: NoteMeta[] = []; let duplicatesRemoved = 0;
  for (const n of input.notes) {
    const k = noteKey(n);
    if (seen.has(k)) { duplicatesRemoved++; continue; }
    seen.add(k); unique.push(n);
  }
  const systems = input.systems;
  const dev = systems.find(s => s.role === "DEV");
  const issues = inputProblems(input,cfg);
  const installed = new Set(systems.flatMap(s => Object.keys(s.components ?? {})));
  const includedInSystem = (n: NoteMeta, sys: SystemInfo): boolean | undefined => {
    if (!n.includedIn) return undefined;
    const [comp, lvl] = n.includedIn.split(":").map(x => x.trim());
    const cur = sys.components?.[comp];
    return comparableLevel(cur,lvl) ? cmpVersion(cur,lvl)>=0 : undefined;
  };
  const obsoleteImplemented = (n: NoteMeta) => isObsolete(n) && implementedAnywhere(input, n.note).length > 0;
  const pruned: BulkAnalysis["pruned"] = []; const prunedKeys = new Set<string>();
  for (const n of unique) {
    const scopeReviewed=systems.length>0&&systems.every(s=>n.reviewedSystems?.includes(s.sid));
    const st = scopeReviewed ? (n.status ?? "").toLowerCase() : "";
    let reason: string | undefined;
    // P0: an obsolete version that is implemented must NOT be pruned silently;
    // it needs an explicit disposition (update / de-implement / risk-accept).
    if (scopeReviewed && isObsolete(n) && !obsoleteImplemented(n)) reason = `status: ${n.status}`;
    else if (scopeReviewed && !isObsolete(n) && (/superseded/.test(st) || (n.supersededBy && unique.some(x => x.note === n.supersededBy))))
      reason = `superseded by ${n.supersededBy ?? "newer note"}`;
    else if (/not relevant|not applicable|cannot be implemented/.test(st) && !obsoleteImplemented(n)) reason = `status: ${n.status}`;
    else if (!issues.length && systems.length && systems.every(s => implementedExact(input, n.note, s.sid, n.version)))
      reason = `already implemented (exact version ${n.version}) in all systems`;
    else if (n.includedIn && systems.length) {
      const [comp, lvl] = n.includedIn.split(":").map(x => x.trim());
      // P0: SP inclusion is per system. DEV inclusion never prunes QAS/PRD work.
      if (!issues.length && systems.every(s => includedInSystem(n, s) === true))
        reason = `already included in ${comp} ${lvl} in all systems`;
      // A planned target stack is not evidence of current implementation.
    }
    if (!reason && cfg.usedComponents?.length && n.component && !cfg.usedComponents.includes(n.component))
      reason = `component ${n.component} not in used-components relevance filter`;
    if (!reason && systems.length && systems.every(s=>s.inventoryComplete===true) && installed.size && n.component && !installed.has(n.component))
      reason = `component ${n.component} not installed in any inventoried system`;
    if (!reason && cfg.usedObjects?.length && n.objects?.length && !n.objects.some(o => cfg.usedObjects!.includes(o)))
      reason = "none of the affected objects are in the used-objects relevance filter";
    if (reason) { pruned.push({ note: n.note, version: n.version, reason }); prunedKeys.add(noteKey(n)); }
  }
  const remaining = unique.filter(n => !prunedKeys.has(noteKey(n)));
  const actionable = remaining.filter(n => !obsoleteImplemented(n));
  const funnel = [
    { stage: "imported", remaining: input.notes.length, removed: 0 },
    { stage: "deduplicated", remaining: unique.length, removed: duplicatesRemoved },
    { stage: "relevance + superseded/SP + implemented pruning (obsolete-but-implemented kept)", remaining: remaining.length, removed: pruned.length },
  ];
  // Compatibility matrix: note x system, checked before DEV is touched.
  // Prerequisite completion and implemented status require exact version + exact system.
  const compatibility: CompatCell[] = [];
  for (const n of unique) for (const sys of systems) {
    const base = { note: n.note, version: n.version, system: sys.sid };
    if (prunedKeys.has(noteKey(n))) { compatibility.push({ ...base, status: "pruned", reasons: [pruned.find(p => p.note === n.note && p.version === n.version)!.reason] }); continue; }
    if (obsoleteImplemented(n)) {
      const where = implementedAnywhere(input, n.note).map(i => `${i.sid}${i.version ? " v" + i.version : " (version unknown)"}`).join(", ");
      compatibility.push({ ...base, status: "blocked", reasons: [`obsolete version implemented in ${where} — not pruned; disposition required (update/de-implement/risk-accept), do not implement this version in ${sys.sid}`] });
      continue;
    }
    if (implementedExact(input, n.note, sys.sid, n.version)) { compatibility.push({ ...base, status: "implemented", reasons: [`exact version ${n.version} implemented in ${sys.sid}`] }); continue; }
    const implHere = input.implemented.filter(i => i.note === n.note && i.sid === sys.sid);
    if (implHere.length) {
      compatibility.push({ ...base, status: "unknown", reasons: [`implemented in ${sys.sid} at version ${implHere.map(i => i.version ?? "unknown").join(",")}, plan version is ${n.version ?? "unknown"} — exact-version completion not proved`] });
      continue;
    }
    if (includedInSystem(n, sys) === true) {
      compatibility.push({ ...base, status: "included", reasons: [`fix already included in ${n.includedIn} in ${sys.sid} (other systems checked separately)`] });
      continue;
    }
    const reasons: string[] = []; let blocked = false, unknown = false;
    const local = scoped(n,sys.sid);
    if (!n.reviewedSystems?.includes(sys.sid) && !n.systemEvidence?.[sys.sid]) {unknown=true; reasons.push("No reviewed applicability evidence for "+sys.sid);}
    if (!n.prerequisitesReviewed) {unknown=true; reasons.push("Prerequisites not explicitly reviewed");}
    if (!n.component || !sys.components?.[n.component]) {unknown=true; reasons.push("Component inventory unknown for "+sys.sid);}
    if (!["clear","unlocked","none"].includes(String(n.objectLockStatus??"").toLowerCase()) && !(n.lockedObjects?.length)) {unknown=true; reasons.push("Object lock status unknown");}
    if (manualStatus(local)==="unknown") {unknown=true; reasons.push("Manual activity status unknown");}
    if (manualStatus(local)==="required" && !(n.manualPre?.length||n.manualPost?.length)) {unknown=true; reasons.push("Required manual activity details unknown");}
    if (!/^\d+$/.test(n.version??"")) {unknown=true; reasons.push("Exact note version missing");}
    if (n.includedIn && includedInSystem(n, sys) === undefined) { unknown = true; reasons.push(`SP inclusion ${n.includedIn} cannot be checked in ${sys.sid}: component level unknown`); }
    if (applicabilityStatus(local) === "not-applicable") { blocked = true; reasons.push("SNOTE applicability: not applicable"); }
    else if (applicabilityStatus(local) === "unknown") { unknown = true; reasons.push("SNOTE applicability missing/unknown"); }
    if ((n.lockedObjects?.length ?? 0) > 0) { blocked = true; reasons.push(`locked object(s): ${n.lockedObjects!.join(", ")}`); }
    if (n.tci && n.tciReady !== true) { blocked = true; reasons.push("TCI package not ready"); }
    if (n.kernelMin) {
      if (!comparableLevel(sys.kernel,n.kernelMin)) { unknown = true; reasons.push(`kernel unknown, needs >= ${n.kernelMin}`); }
      else if (cmpVersion(sys.kernel, n.kernelMin) < 0) { blocked = true; reasons.push(`kernel ${sys.kernel} < ${n.kernelMin}`); }
    }
    const checkComp = (spec: string | undefined, kind: "min" | "max") => {
      if (!spec) return;
      const [comp, lvl] = spec.split(":").map(x => x.trim());
      const have = sys.components?.[comp];
      if (!comparableLevel(have,lvl)) { unknown = true; reasons.push(`${comp} level unknown (${kind} ${lvl})`); }
      else if (kind === "min" && cmpVersion(have, lvl) < 0) { blocked = true; reasons.push(`${comp} ${have} < ${lvl}`); }
      else if (kind === "max" && cmpVersion(have, lvl) > 0) { blocked = true; reasons.push(`${comp} ${have} > validity max ${lvl} (fix already in SP)`); }
    };
    checkComp(n.componentMin, "min"); checkComp(n.componentMax, "max");
    for (const other of remaining) if ((n.conflicts??[]).includes(other.note)||(other.conflicts??[]).includes(n.note)) { blocked=true; reasons.push(`conflicts with ${other.note} in set`); }
    for (const spec of n.prerequisites ?? []) {
      const pre = parsePrerequisite(spec);
      const candidates = unique.filter(x => x.note === pre.note);
      const live = candidates.filter(x => !prunedKeys.has(noteKey(x)) && !obsoleteImplemented(x));
      const exactLive = pre.version ? live.find(x=>x.version===pre.version) : undefined;
      if (exactLive) continue; // in plan at exact version; topo order implements/transports it first
      const required = pre.version;
      if (required && implementedExact(input, pre.note, sys.sid, required)) continue;
      if (required && candidates.some(x => x.version===required && includedInSystem(x, sys) === true)) continue;
      if (live.length && pre.version) { blocked = true; reasons.push(`prerequisite ${pre.note} exact version ${pre.version} not in plan (plan has ${live.map(x => x.version ?? "unknown").join(",")}) and not implemented in ${sys.sid}`); }
      else if (!required) { unknown = true; reasons.push(`prerequisite ${pre.note} version not specified — exact-version completion in ${sys.sid} cannot be proved`); }
      else { blocked = true; reasons.push(`prerequisite ${pre.note} version ${required} not implemented in ${sys.sid} (exact version + system required)`); }
    }
    compatibility.push({ ...base, status: blocked ? "blocked" : unknown ? "unknown" : "compatible", reasons });
  }
  const matrix=new Map(compatibility.map(c=>[`${c.note}@${c.version??""}|${c.system}`,c]));
  let changed=true;
  while(changed) {
    changed=false;
    for (const n of actionable) for(const sys of systems) {
      const c=matrix.get(`${noteKey(n)}|${sys.sid}`);
      if(!c || !["compatible","unknown"].includes(c.status)) continue;
      for(const spec of n.prerequisites??[]) {
        const pre=parsePrerequisite(spec); if(!pre.version) continue;
        const prior=matrix.get(`${pre.note}@${pre.version}|${sys.sid}`);
        if(prior?.status==="blocked" || (prior?.status==="unknown"&&c.status==="compatible")){
          c.status=prior.status; c.reasons.push(`Prerequisite ${pre.note} v${pre.version} ${prior.status} in ${sys.sid}`);changed=true;
        }
      }
    }
  }
  const compatibilitySummary: Record<string, number> = {};
  for (const c of compatibility) compatibilitySummary[c.status] = (compatibilitySummary[c.status] ?? 0) + 1;
  // Manual activities register. Transportable steps consolidate across notes (done once in DEV).
  // Nontransportable steps consolidate across notes ONLY within one system, never across systems.
  const reg = new Map<string, ManualActivity>();
  const manualMinutes = cfg.effort?.manualMinutesPerActivity ?? 30;
  const systemSids = systems.length ? systems.map(s => s.sid) : [dev?.sid ?? "DEV"];
  for (const n of actionable) {
    const add = (phase: "pre" | "post", step: string) => {
      const type = manualType(step), owner = ownerFor(step, cfg), transportable = isTransportableStep(step);
      const scopes = transportable ? [dev?.sid ?? "DEV"] : systemSids;
      for (const system of scopes) {
        const key = `${phase}|${owner}|${system}|${transportable}|${n.note}|${step.trim()}`;
        const cur = reg.get(key);
        if (cur) { if (!cur.notes.includes(n.note)) cur.notes.push(n.note); continue; }
        reg.set(key, { id: `MA-${reg.size + 1}`, phase, step, type, owner, notes: [n.note],
          blocking: phase === "pre", effortMinutes: manualMinutes, system, transportable });
      }
    };
    for (const s of n.manualPre ?? []) add("pre", s);
    for (const s of n.manualPost ?? []) add("post", s);
  }
  const manualRegister = [...reg.values()].sort((a, b) =>
    a.owner.localeCompare(b.owner) || a.phase.localeCompare(b.phase) || a.system.localeCompare(b.system) || a.step.localeCompare(b.step));
  manualRegister.forEach((m, i) => m.id = `MA-${i + 1}`);
  const manualByOwner: BulkAnalysis["manualByOwner"] = {}; const manualByType: Record<string, number> = {};
  for (const m of manualRegister) {
    const o = manualByOwner[m.owner] ??= { activities: 0, notes: 0, effortHours: 0, blocking: 0 };
    o.activities++; o.notes += m.notes.length; o.effortHours += m.effortMinutes / 60; if (m.blocking) o.blocking++;
    manualByType[m.type] = (manualByType[m.type] ?? 0) + 1;
  }
  // Automatic candidates for native SNOTE Batch Processing in DEV, in topological order.
  const byId = new Map<string, NoteMeta>();
  for (const n of [...actionable].sort(versionRank))
    if (!byId.has(n.note)) byId.set(n.note, n);
  const { order } = topoOrder([...byId.values()]);
  const devCell = new Map(compatibility.filter(c => c.system === dev?.sid).map(c => [`${c.note}@${c.version ?? ""}`, c]));
  const automaticCandidates: string[] = [];
  const automaticExclusions: BulkAnalysis["automaticExclusions"] = [];
  for (const id of order) {
    const n = byId.get(id)!;
    const cell = devCell.get(noteKey(n));
    const reasons = automaticExclusionReasons(scoped(n,dev?.sid??""));
    if(!n.objects?.length) reasons.push("Affected objects unknown — test scope unproved");
    for(const other of actionable)if(other.note!==n.note && n.objects?.some(o=>other.objects?.includes(o))) reasons.push("Shared object with "+other.note+" — independent sequencing review required");
    if(n.includedIn){
      const [comp,lvl]=n.includedIn.split(":");
      if(systems.some(s=>!atLeast(s.components?.[comp],lvl) && atLeast(cfg.targetComponentsBySystem?.[s.sid]?.[comp]??cfg.targetComponents?.[comp],lvl)))
        reasons.push("Target support package is planned, not current evidence — verify before note implementation");
    }
    if (issues.length||input.missing.length) reasons.push("Input incomplete or contradictory — no automatic candidate");
    const allCells = compatibility.filter(c=>c.note===n.note&&c.version===n.version);
    for (const other of allCells) if (other.system!==dev?.sid && ["blocked","unknown"].includes(other.status)) reasons.push(`${other.system} compatibility ${other.status}: ${other.reasons.join("; ")}`);
    if (n.reversible===undefined || n.downtime===undefined || n.restart===undefined || n.tci===undefined) reasons.push("Risk/downtime/restart/TCI or reversibility status unknown");
    else if(n.reversible===false||n.downtime||n.restart)reasons.push("Risk/downtime/restart requires human review");
    if (allCells.some(c=>manualStatus(scoped(n,c.system))!=="none" && c.status==="compatible")) reasons.push("Manual activity required or unknown in landscape");

    if (cell && (cell.status === "blocked" || cell.status === "unknown")) reasons.push(...cell.reasons);
    if (cell && (cell.status === "implemented" || cell.status === "included"))
      reasons.push(`already ${cell.status} in DEV (${dev?.sid}) — no SNOTE batch entry needed; transport/verify onward systems separately`);
    for (const spec of n.prerequisites ?? []) {
      const pre = parsePrerequisite(spec);
      const cand = byId.get(pre.note);
      const required = pre.version;
      const doneInDev = required !== undefined && dev !== undefined &&
        (implementedExact(input, pre.note, dev.sid, required) || (cand !== undefined && includedInSystem(cand, dev) === true));
      if (doneInDev || (required && cand?.version===required && automaticCandidates.includes(pre.note))) continue;
      if (cand) reasons.push(`prerequisite ${pre.note} is not an automatic candidate and exact-version completion in DEV is not proved`);
    }
    const uniqReasons = [...new Set(reasons)];
    if (cell?.status === "compatible" && uniqReasons.length === 0) automaticCandidates.push(id);
    else automaticExclusions.push({ note: id, version: n.version, reasons: uniqReasons.length ? uniqReasons : [`DEV compatibility: ${cell?.status ?? "unknown"}`] });
  }
  // Exceptions: only these need human review (automatic candidates with downtime/irreversible included).
  const exceptions: BulkAnalysis["exceptions"] = [];
  for (const n of remaining) {
    const reasons: string[] = [];
    if (obsoleteImplemented(n)) {
      const where = implementedAnywhere(input, n.note).map(i => `${i.sid}${i.version ? " v" + i.version : ""}`).join(", ");
      reasons.push(`obsolete version implemented in ${where} — NOT pruned; disposition required`);
    }
    const excl = automaticExclusions.find(x => x.note === n.note && x.version === n.version);
    if (excl) reasons.push(...excl.reasons.filter(r => !/already (implemented|included) in DEV/.test(r)));
    const manualCount = (n.manualPre?.length ?? 0) + (n.manualPost?.length ?? 0);
    if (manualCount >= 3) reasons.push(`manual-heavy (${manualCount} steps)`);
    if (n.reversible === false) reasons.push("irreversible");
    if (n.downtime) reasons.push("downtime required");
    if (remaining.filter(x => x.note === n.note).length > 1) reasons.push("multiple versions of this note in set — confirm exact version");
    if (reasons.length) exceptions.push({ note: n.note, version: n.version, reasons: [...new Set(reasons)] });
  }
  // Waves: contiguous chunks of the topological order. Never re-sorted by risk/component,
  // so a prerequisite is always in the same or an earlier wave than its dependents.
  const waveSize = Number.isSafeInteger(cfg.waveSize)&&cfg.waveSize!>0&&cfg.waveSize!<=1000?cfg.waveSize!:25;
  const waves: Wave[] = [];
  for (let i = 0; i < automaticCandidates.length; i += waveSize) {
    const ns = automaticCandidates.slice(i, i + waveSize);
    const manual = manualRegister.filter(m => m.notes.some(x => ns.includes(x))).length;
    const riskOf = (n: NoteMeta) => n.downtime || n.reversible === false ? "high" : (n.tci || n.restart) ? "medium" : "low";
    waves.push({ id: `WAVE-${waves.length + 1}`, notes: ns,
      components: [...new Set(ns.map(id => byId.get(id)!.component ?? "UNKNOWN"))].sort(),
      risk: ns.some(id => riskOf(byId.get(id)!) === "high") ? "high" : ns.some(id => riskOf(byId.get(id)!) === "medium") ? "medium" : "low",
      manualActivities: manual, tciCandidates: ns.filter(id => byId.get(id)!.tci && byId.get(id)!.tciReady === true),
      effortHours: Math.round(((cfg.effort?.waveOverheadMinutes ?? 60) + ns.length * (cfg.effort?.batchMinutesPerNote ?? 5) + manual * manualMinutes) / 60 * 10) / 10 });
  }
  const reviewMin = cfg.effort?.reviewMinutesPerNote ?? 30;
  const rawManual = actionable.reduce((a,n)=>a+[...(n.manualPre??[]),...(n.manualPost??[])].reduce((sum,step)=>sum+(isTransportableStep(step)?1:systemSids.length),0),0);
  const oneByOne = (unique.length * reviewMin + rawManual * manualMinutes) / 60;
  const funnelHours = (exceptions.length * reviewMin + waves.length * (cfg.effort?.waveOverheadMinutes ?? 60)
    + automaticCandidates.length * (cfg.effort?.batchMinutesPerNote ?? 5) + manualRegister.length * manualMinutes) / 60;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const devStatusOf = (n: NoteMeta) => devCell.get(noteKey(n))?.status;
  const hold = !!(issues.length||input.missing.length||compatibility.some(c=>c.status==="unknown"||c.status==="blocked")||
    automaticExclusions.some(e=>e.reasons.some(r=>/unknown|missing|not explicitly reviewed|incomplete/i.test(r))));
  return {
    totalImported: input.notes.length, duplicatesRemoved, uniqueNotes: unique.length, pruned,
    automaticCandidates:hold?[]:automaticCandidates, reviewCandidates:hold?automaticCandidates:[], reviewWaves:hold?waves:[], automaticExclusions, funnel,
    compatibility, compatibilitySummary, manualRegister, manualByOwner, manualByType, waves:hold?[]:waves, exceptions,
    executive: {
      total: unique.length, ready: hold?0:automaticCandidates.length,
      blocked: remaining.filter(n => devStatusOf(n) === "blocked").length,
      unknown: remaining.filter(n => devStatusOf(n) === "unknown").length,
      manualHeavy: remaining.filter(n => (n.manualPre?.length ?? 0) + (n.manualPost?.length ?? 0) >= 3).length,
      pruned: pruned.length, waves: hold?0:waves.length,
      estimatedHoursOneByOne: hold?null:r1(oneByOne), estimatedHoursFunnel: hold?null:r1(funnelHours),
      estimatedHoursSaved: hold ? 0 : r1(Math.max(0, oneByOne - funnelHours)),
      estimateNote: `Estimate only: ${reviewMin} min human review/note one-by-one vs exception-only review + ${cfg.effort?.batchMinutesPerNote ?? 5} min/note native SNOTE Batch Processing handling + wave overhead; manual effort ${manualMinutes} min/scoped activity (nontransportable steps counted per system). Tune via config.effort. Not a measured saving.`,
    },
  };
}
export function renderManualCsv(p: Plan): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = [["id", "phase", "type", "owner", "system", "transportable", "blocking", "effort_minutes", "notes", "step", "done", "evidence"].join(",")];
  for (const m of p.bulk?.manualRegister ?? [])
    rows.push([m.id, m.phase, m.type, m.owner, m.system, String(m.transportable), String(m.blocking), String(m.effortMinutes), q(m.notes.join(";")), q(m.step), "", ""].join(","));
  return rows.join("\n") + "\n";
}

/** One vertex per note number, with prerequisites pointing to their dependents. */
export function renderDot(input: Input, p: Plan): string {
  const imported = new Set(input.notes.map(n => n.note));
  const ids = new Set(imported);
  const blocked = new Set(p.bulk.compatibility.filter(c => c.status === "blocked").map(c => c.note));
  const wave = new Map<string, string>();
  for (const w of p.bulk.waves) for (const id of w.notes) wave.set(id, w.id);
  for (const w of p.bulk.reviewWaves ?? []) for (const id of w.notes) wave.set(id, w.id + " (review only)");

  const quote = (s: string) => JSON.stringify(s);
  const edges = new Set<string>();
  const conflicts = new Set<string>();
  for (const n of input.notes) {
    for (const spec of n.prerequisites ?? []) {
      const pre = parsePrerequisite(spec);
      ids.add(pre.note);
      const label = pre.version ? ` [label=${quote("v" + pre.version)}]` : "";
      edges.add(`  ${quote(pre.note)} -> ${quote(n.note)}${label};`);
    }
    for (const other of n.conflicts ?? []) if (imported.has(other)) {
      conflicts.add(n.note);
      conflicts.add(other);
    }
  }

  const lines = ["digraph prerequisites {", "  rankdir=LR;"];
  for (const id of ids) {
    const attrs = [`label=${quote(id + " / " + (wave.get(id) ?? "no wave"))}`];
    if (blocked.has(id) || conflicts.has(id)) attrs.push('style=filled', 'fillcolor="mistyrose"', 'color="red"');
    if (conflicts.has(id)) attrs.push("shape=octagon");
    lines.push(`  ${quote(id)} [${attrs.join(", ")}];`);
  }
  return [...lines, ...edges, "}", ""].join("\n");
}
