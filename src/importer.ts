import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { join, basename, extname } from "node:path";
import type { NoteMeta, SystemInfo, Implemented } from "./index.js";

/**
 * Importers for real SAP export shapes. This tool never connects to SAP and
 * never handles credentials: a human with S-user / system access exports
 * ALV lists (SE16N, SNOTE, System Recommendations, CVERS, System > Status)
 * and this converts them into a workbench input directory.
 * Unknown columns and unprovable fields are flagged, never invented.
 */

export type ExportKind = "notes" | "implemented" | "cvers" | "system-info" | "kernel-text" | "unknown";
export interface FileReport {
  file: string; kind: ExportKind; delimiter?: string; sid?: string;
  rowsIn: number; rowsOut: number; rowsSkipped: number;
  mappedColumns: Record<string, string>; unknownColumns: string[];
  warnings: string[]; sha256: string;
}
export interface ImportResult {
  notes: NoteMeta[]; systems: SystemInfo[]; implemented: Implemented[];
  files: FileReport[]; warnings: string[];
  /** Fields the exports could not prove; these stay unknown in the plan. */
  unknownFields: string[];
}
export interface ImportOptions {
  /** Default SID for exports without a SID column / filename prefix. */
  sid?: string;
  /** SID -> role (DEV/QAS/PRD). Roles are never guessed from a SID. */
  roles?: Record<string, string>;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const normHeader = (h: string) =>
  h.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
const stripZeros = (v: string) => v.trim().replace(/^0+(?=\d)/, "");
export const normNote = (v: string) => stripZeros(String(v).trim());
export const normVersion = (v: string) => stripZeros(String(v).trim());

/** Header aliases seen in SE16N technical names, ALV labels and SysRec Excel exports. */
const ALIASES: Record<string, string[]> = {
  note: ["numm", "note", "notenumber", "sapnote", "sapnotenumber", "ossnote", "noteid", "number"],
  version: ["versno", "version", "noteversion", "vers"],
  title: ["stext", "shorttext", "title", "notetext", "description", "text", "notetitle"],
  component: ["component", "softwarecomponent", "affectedcomponent", "comp", "dlvunit", "sapcomponent"],
  applicationComponent: ["themk", "applicationcomponent", "appcomponent"],
  priority: ["priority", "priorit", "notepriority"],
  category: ["category", "type", "notetype", "notecategory", "classification"],
  prstatus: ["prstatus", "implementationstatus", "implstatus", "statusinsystem", "systemstatus"],
  ntstatus: ["ntstatus", "processingstatus"],
  status: ["status", "notestatus", "processingstate"],
  prerequisites: ["prerequisites", "prerequisitenotes", "requirednotes", "dependson"],
  conflicts: ["conflicts", "conflictingnotes"],
  supersededBy: ["supersededby", "replacedby"],
  manualActivity: ["manualactivity", "manualactivities", "manual", "hasmanualactivity"],
  manualPre: ["manualpre", "preimplementation", "manualactivitiespre"],
  manualPost: ["manualpost", "postimplementation", "manualactivitiespost"],
  correctionInstructions: ["correctioninstructions", "corrections", "cinstructions", "numberofcorrections"],
  tci: ["tci", "istci", "transportbasedcorrection"],
  tciReady: ["tciready", "tciavailable"],
  downtime: ["downtime", "requiresdowntime"],
  restart: ["restart", "requiresrestart"],
  reversible: ["reversible", "canbereset"],
  objects: ["objects", "correctedobjects", "affectedobjects"],
  lockedObjects: ["lockedobjects"],
  kernelMin: ["kernelmin", "minimumkernel", "kernelrequired"],
  componentMin: ["componentmin", "minimumcomponent"],
  componentMax: ["componentmax", "validitymax"],
  includedIn: ["includedin", "deliveredwith", "supportpackage", "fixedinsp"],
  sid: ["sid", "system", "systemid", "systemname", "technicalsystem", "sap system"],
  role: ["role", "systemrole", "landscape role"],
  kernel: ["kernel", "kernelrelease", "kernelversion"],
  kernelPatch: ["kernelpatch", "patchlevel", "kernelpatchlevel", "patchnumber"],
  release: ["release", "saprelease", "componentrelease"],
  extrelease: ["extrelease", "splevel", "patchlevelofcomponent", "supportpackagelevel", "sp"],
  compType: ["comptype", "componenttype"],
  validityComponent: ["depakidv", "depakid"],
  validityEvent: ["dealeidv", "dealeid", "aleid", "pakid"],
};
/** Columns recognised but deliberately not mapped into the plan. */
const IGNORED = new Set([
  "releasedate", "releasedon", "date", "changedon", "createdon", "language", "langu",
  "cwbuser", "user", "username", "reqid", "transportrequest", "implprogress",
  "cvss", "cvssscore", "url", "link", "myear", "insta", "mnumm", "incomplete",
  "client", "mandt", "hostname", "host", "instance", "operatingsystem", "database",
  "product", "productversion", "installationnumber", "customer", "solution",
]);
const aliasToField = new Map<string, string>();
for (const [field, names] of Object.entries(ALIASES))
  for (const n of names) aliasToField.set(normHeader(n), field);

function splitDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = []; let cur: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === "") q = true;
    else if (c === delim) { cur.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      cur.push(cell); cell = "";
      if (cur.some(x => x.trim())) rows.push(cur);
      cur = [];
    } else cell += c;
  }
  if (cell || cur.length) { cur.push(cell); if (cur.some(x => x.trim())) rows.push(cur); }
  return rows;
}

export interface ParsedExport {
  delimiter: string; headers: string[]; fields: (string | undefined)[];
  rows: Record<string, string>[]; titleRowsSkipped: number;
}
/** Parse CSV/TSV/semicolon/pipe ALV exports, skipping title rows above the header. */
export function parseExport(text: string): ParsedExport {
  const clean = text.replace(/^\uFEFF/, "").replace(/^sep=.\r?\n/im, "");
  let best: ParsedExport | undefined; let bestScore = -1;
  for (const delim of ["\t", ";", ",", "|"]) {
    const rows = splitDelimited(clean, delim);
    for (let h = 0; h < Math.min(rows.length, 10); h++) {
      const headers = rows[h].map(x => x.trim());
      const fields = headers.map(x => aliasToField.get(normHeader(x)));
      const score = fields.filter(Boolean).length * 10 + headers.length;
      if (fields.filter(Boolean).length >= 2 && score > bestScore) {
        bestScore = score;
        best = {
          delimiter: delim === "\t" ? "tab" : delim, headers, fields, titleRowsSkipped: h,
          rows: rows.slice(h + 1)
            .filter(r => r.some(x => x.trim()) && !/^\*+$/.test(r.join("").trim()))
            .map(r => Object.fromEntries(headers.map((_, i) => [fields[i] ?? `__unknown_${i}`, (r[i] ?? "").trim()]))),
        };
      }
    }
  }
  if (!best) throw new Error("no recognisable header row (need at least 2 known SAP export columns)");
  return best;
}

export function classify(fields: (string | undefined)[], fileName: string): ExportKind {
  const f = new Set(fields.filter(Boolean) as string[]);
  const name = basename(fileName).toLowerCase();
  if (f.has("component") && f.has("release") && f.has("extrelease")) return "cvers";
  if (/cvers/.test(name) && f.has("component")) return "cvers";
  if (f.has("note") && (f.has("prstatus") || f.has("ntstatus")) && !f.has("category") && !f.has("priority")) return "implemented";
  if (/cwbnthead|cwbntcust|cwbntcomp|implemented/.test(name) && f.has("note")) return "implemented";
  if (f.has("note")) return "notes";
  if (f.has("kernel") || f.has("kernelPatch") || (f.has("sid") && f.has("role"))) return "system-info";
  return "unknown";
}

const boolish = (v?: string): boolean | undefined => {
  if (v === undefined || v.trim() === "") return undefined;
  if (/^(true|yes|y|1|x|required)$/i.test(v.trim())) return true;
  if (/^(false|no|n|0|-|none|not required)$/i.test(v.trim())) return false;
  return undefined;
};
const listish = (v?: string): string[] =>
  !v?.trim() ? [] : v.split(/[;|]/).map(s => s.trim()).filter(Boolean)
    .map(s => { const m = s.match(/^0*(\d+)(?:[:@]0*(\d+))?$/); return m ? m[1] + (m[2] ? ":" + m[2] : "") : s; });

/** CWBNTCUST-PRSTATUS / SNOTE implementation status -> plan semantics. */
export function mapPrstatus(raw: string): {
  implemented: boolean; status?: string; applicability?: string; warning?: string;
} {
  const v = raw.trim().toLowerCase();
  if (v === "e" || /completely implemented/.test(v)) return { implemented: true, status: "Completely implemented", applicability: "applicable" };
  if (v === "v" || /obsolete version implemented/.test(v))
    return { implemented: true, status: "Obsolete version implemented", warning: "obsolete version implemented — disposition required, never pruned (NW019)" };
  if (v === "o" || v === "obsolete")
    return { implemented: false, status: "Obsolete", warning: "PRSTATUS O: correction already in support package level — not recorded as exact-version implemented" };
  if (v === "u" || /incompletely implemented/.test(v))
    return { implemented: false, status: "Incompletely implemented", warning: "incompletely implemented — not counted as implemented" };
  if (v === "n" || /can be implemented/.test(v)) return { implemented: false, status: "Can be implemented", applicability: "applicable" };
  if (v === "-" || /cannot be implemented|not applicable/.test(v))
    return { implemented: false, status: "Cannot be implemented", applicability: "not-applicable" };
  if (!v) return { implemented: false };
  return { implemented: false, status: raw.trim(), warning: `unrecognised implementation status "${raw.trim()}" — treated as not implemented` };
}

function sidFromFile(fileName: string): string | undefined {
  const m = basename(fileName).match(/^([A-Za-z][A-Za-z0-9]{2})[_-]/);
  return m ? m[1].toUpperCase() : undefined;
}

export function importExports(dir: string, opts: ImportOptions = {}): ImportResult {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`export dir not found: ${dir}`);
  const notesByKey = new Map<string, NoteMeta>();
  const systemsBySid = new Map<string, SystemInfo>();
  const implemented: Implemented[] = [];
  const files: FileReport[] = []; const warnings: string[] = [];
  const system = (sid: string): SystemInfo => {
    const key = sid.toUpperCase();
    let s = systemsBySid.get(key);
    if (!s) {
      s = { sid: key, role: (opts.roles?.[key] ?? "").toUpperCase(), components: {} };
      systemsBySid.set(key, s);

    }
    return s;
  };
  const note = (n: NoteMeta) => {
    const key = `${n.note}@${n.version ?? ""}`;
    const cur = notesByKey.get(key);
    if (!cur) { notesByKey.set(key, n); return; }
    for (const [k, v] of Object.entries(n))
      if (v !== undefined && v !== "" && !(Array.isArray(v) && !v.length) && (cur as any)[k] === undefined)
        (cur as any)[k] = v;
  };

  const names = readdirSync(dir).filter(n => /\.(csv|tsv|txt|tab)$/i.test(n)).sort();
  if (!names.length) throw new Error(`no .csv/.tsv/.txt exports in ${dir}`);
  for (const name of names) {
    const text = readFileSync(join(dir, name), "utf8");
    const report: FileReport = {
      file: name, kind: "unknown", rowsIn: 0, rowsOut: 0, rowsSkipped: 0,
      mappedColumns: {}, unknownColumns: [], warnings: [], sha256: sha(text),
    };
    files.push(report);
    // disp+work -V / kernel banner text
    if (/kernel release/i.test(text) && /patch number/i.test(text)) {
      report.kind = "kernel-text";
      const rel = text.match(/kernel release\s+([\d.]+)/i)?.[1];
      const patch = text.match(/patch number\s+(\d+)/i)?.[1];
      const sid = sidFromFile(name) ?? opts.sid;
      report.rowsIn = 1;
      if (rel && sid) {
        system(sid).kernel = rel; report.sid = sid.toUpperCase(); report.rowsOut = 1;
        report.mappedColumns = { "kernel release": "kernel" };
        if (patch) report.warnings.push(`kernel patch ${patch} recorded in report only; plan compares kernel release ${rel} (kernelMin is a release, e.g. 7.93)`);
      } else report.warnings.push("kernel banner without SID — name file <SID>_kernel.txt or pass --sid");
      continue;
    }
    let parsed: ParsedExport;
    try { parsed = parseExport(text); }
    catch (e: any) { report.warnings.push(`skipped: ${e.message}`); continue; }
    report.delimiter = parsed.delimiter;
    report.rowsIn = parsed.rows.length;
    if (parsed.titleRowsSkipped) report.warnings.push(`skipped ${parsed.titleRowsSkipped} title row(s) above header`);
    parsed.headers.forEach((h, i) => {
      const f = parsed.fields[i];
      if (f) report.mappedColumns[h] = f;
      else if (!IGNORED.has(normHeader(h))) report.unknownColumns.push(h);
    });
    report.kind = classify(parsed.fields, name);
    const fileSid = sidFromFile(name) ?? opts.sid;
    if (report.kind === "unknown") {
      report.warnings.push("unrecognised export shape — no rows imported; check headers against docs/fetching-data.md");
      continue;
    }
    for (const row of parsed.rows) {
      const sid = (row.sid || fileSid || "").toUpperCase() || undefined;
      if (report.kind === "cvers") {
        if (!row.component || !row.release) { report.rowsSkipped++; continue; }
        if (!sid) { report.rowsSkipped++; report.warnings.push("CVERS row without SID skipped — name file <SID>_cvers.tsv or pass --sid"); continue; }
        const sp = row.extrelease ? stripZeros(row.extrelease.replace(/\D/g, "") || "0") : "0";
        system(sid).components![row.component.trim().toUpperCase()] = `${row.release.trim()}/${sp}`;
        report.sid = sid; report.rowsOut++;
      } else if (report.kind === "system-info") {
        if (!sid) { report.rowsSkipped++; continue; }
        const s = system(sid);
        if (row.role) s.role = row.role.trim().toUpperCase();
        if (row.kernel) s.kernel = row.kernel.trim().replace(/^kernel\s*/i, "");
        if (row.kernelPatch) report.warnings.push(`${sid}: kernel patch ${row.kernelPatch} in report only; plan compares release`);
        report.sid = sid; report.rowsOut++;
      } else if (report.kind === "implemented") {
        if (!row.note || !/^\d+$/.test(row.note.trim())) { report.rowsSkipped++; continue; }
        if (!sid) { report.rowsSkipped++; report.warnings.push("implemented row without SID skipped — name file <SID>_cwbnthead.tsv or pass --sid"); continue; }
        const mapped = mapPrstatus(row.prstatus ?? row.status ?? "");
        if (mapped.warning) report.warnings.push(`note ${normNote(row.note)} @${sid}: ${mapped.warning}`);
        if (mapped.implemented)
          implemented.push({ note: normNote(row.note), sid, version: row.version ? normVersion(row.version) : undefined });
        // Keep the note in the candidate set so obsolete/incomplete states stay visible.
        note({
          note: normNote(row.note), version: row.version ? normVersion(row.version) : undefined,
          title: row.title || undefined, status: mapped.status,
          component: row.component?.trim().toUpperCase() || undefined,
          snoteApplicability: mapped.applicability,
        });
        report.sid = sid; report.rowsOut++;
      } else { // notes
        if (!row.note || !/^\d+$/.test(row.note.trim())) { report.rowsSkipped++; continue; }
        const mapped = row.prstatus ? mapPrstatus(row.prstatus) : undefined;
        if (mapped?.warning) report.warnings.push(`note ${normNote(row.note)}: ${mapped.warning}`);
        const manual = boolish(row.manualActivity);
        if (row.applicationComponent && !row.component)
          report.warnings.push(`note ${normNote(row.note)}: THEMK/application component "${row.applicationComponent}" is not a software component — component left unknown`);
        if (row.validityComponent || row.validityEvent)
          report.warnings.push(`note ${normNote(row.note)}: CWBNTVALID delivery-event IDs are opaque without CWBDEHEAD/CWBCMPNT — validity not mapped, never invented`);
        note({
          note: normNote(row.note), version: row.version ? normVersion(row.version) : undefined,
          title: row.title || undefined,
          component: row.component?.trim().toUpperCase() || undefined,
          priority: row.priority || undefined, category: row.category || undefined,
          status: mapped?.status ?? (row.status || undefined),
          snoteApplicability: mapped?.applicability,
          prerequisites: listish(row.prerequisites), conflicts: listish(row.conflicts),
          supersededBy: row.supersededBy ? normNote(row.supersededBy) : undefined,
          manualActivityStatus: manual === undefined ? undefined : manual ? "required" : "none",
          manualPre: row.manualPre ? row.manualPre.split(/[;|]/).map(s => s.trim()).filter(Boolean) : [],
          manualPost: row.manualPost ? row.manualPost.split(/[;|]/).map(s => s.trim()).filter(Boolean) : [],
          correctionInstructions: row.correctionInstructions ? Number(row.correctionInstructions) : undefined,
          tci: boolish(row.tci), tciReady: boolish(row.tciReady),
          downtime: boolish(row.downtime), restart: boolish(row.restart),
          reversible: boolish(row.reversible),
          objects: listish(row.objects), lockedObjects: listish(row.lockedObjects),
          kernelMin: row.kernelMin || undefined, componentMin: row.componentMin || undefined,
          componentMax: row.componentMax || undefined, includedIn: row.includedIn || undefined,
        });
        if (sid && mapped?.implemented)
          implemented.push({ note: normNote(row.note), sid, version: row.version ? normVersion(row.version) : undefined });
        report.rowsOut++;
      }
    }
    report.warnings = [...new Set(report.warnings)].slice(0, 50);
  }

  const notes = [...notesByKey.values()].sort((a, b) => a.note.localeCompare(b.note, undefined, { numeric: true }));
  const systems = [...systemsBySid.values()].sort((a, b) => a.sid.localeCompare(b.sid));
  const implSeen = new Set<string>();
  const impl = implemented.filter(i => {
    const k = `${i.note}|${i.sid}|${i.version ?? ""}`;
    if (implSeen.has(k)) return false; implSeen.add(k); return true;
  }).sort((a, b) => a.sid.localeCompare(b.sid) || a.note.localeCompare(b.note, undefined, { numeric: true }));

  for (const s of systems) if (!s.role) warnings.push(`system ${s.sid}: role unknown — pass --system ${s.sid}:DEV|QAS|PRD (roles are never guessed from a SID)`);
  const unknownFields: string[] = [];
  const any = (fn: (n: NoteMeta) => boolean) => notes.some(fn);
  if (notes.length && !any(n => !!n.manualActivityStatus)) unknownFields.push("manualActivityStatus (no export proved manual activities — all notes stay non-automatic until confirmed in SNOTE)");
  if (notes.length && !any(n => !!n.snoteApplicability)) unknownFields.push("snoteApplicability (download/check notes in SNOTE; applicability is per system)");
  if (notes.length && !any(n => (n.prerequisites?.length ?? 0) > 0)) unknownFields.push("prerequisites (SNOTE identifies prerequisites at download/implementation; SysRec detail view lists them)");
  if (notes.length && !any(n => n.correctionInstructions !== undefined)) unknownFields.push("correctionInstructions count");
  if (systems.some(s => !s.kernel)) unknownFields.push("kernel release for: " + systems.filter(s => !s.kernel).map(s => s.sid).join(", "));
  if (!systems.length) unknownFields.push("systems (no CVERS/system-info export found)");
  if (!impl.length) unknownFields.push("implemented notes (no CWBNTCUST/CWBNTHEAD export with PRSTATUS E/V found)");

  return { notes, systems, implemented: impl, files, warnings: [...new Set(warnings)], unknownFields };
}

export function renderImportReport(r: ImportResult): string {
  const L = [
    `# Import mapping report`, ``,
    `Notes: ${r.notes.length} · Systems: ${r.systems.map(s => `${s.sid}(${s.role || "role?"})`).join(", ") || "none"} · Implemented rows: ${r.implemented.length}`, ``,
    `No SAP connection was made and no credentials were handled. Unknown fields stay unknown in the plan — never invented.`, ``,
  ];
  for (const f of r.files) {
    L.push(`## ${f.file} — ${f.kind}${f.sid ? ` @${f.sid}` : ""}${f.delimiter ? ` (${f.delimiter})` : ""}`, ``,
      `- rows: ${f.rowsIn} in, ${f.rowsOut} imported, ${f.rowsSkipped} skipped`,
      `- sha256: \`${f.sha256}\``,
      `- mapped: ${Object.entries(f.mappedColumns).map(([k, v]) => `${k} -> ${v}`).join(", ") || "none"}`,
      `- unknown columns (flagged, not imported): ${f.unknownColumns.join(", ") || "none"}`);
    for (const w of f.warnings) L.push(`- warning: ${w}`);
    L.push(``);
  }
  if (r.warnings.length) L.push(`## Warnings`, ``, ...r.warnings.map(w => `- ${w}`), ``);
  L.push(`## Still unknown (needs S-user / SNOTE / manual confirmation)`, ``,
    ...(r.unknownFields.length ? r.unknownFields.map(u => `- ${u}`) : ["- none"]), ``);
  return L.join("\n");
}

/** Write a workbench input directory + mapping report. Returns written paths. */
export function writeImported(r: ImportResult, outDir: string): string[] {
  mkdirSync(outDir, { recursive: true });
  const written: string[] = [];
  const put = (name: string, content: string) => { writeFileSync(join(outDir, name), content); written.push(join(outDir, name)); };
  put("notes.json", JSON.stringify(r.notes, null, 2) + "\n");
  put("systems.json", JSON.stringify(r.systems, null, 2) + "\n");
  put("implemented.csv", "note,sid,version\n" + r.implemented.map(i => `${i.note},${i.sid},${i.version ?? ""}`).join("\n") + (r.implemented.length ? "\n" : ""));
  put("import-report.md", renderImportReport(r));
  put("import-report.json", JSON.stringify({ files: r.files, warnings: r.warnings, unknownFields: r.unknownFields }, null, 2) + "\n");
  return written;
}
