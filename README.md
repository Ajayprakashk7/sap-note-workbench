# sap-note-workbench

![sap-note-workbench](assets/readme-banner.png)

**Experimental review candidate — do not rely on automated outcomes for real SAP decisions.** [New evidence-gate contract](docs/review-gate.md).

**Make SAP Note implementation easy — before you touch SNOTE.** Offline planning workbench: prerequisite/conflict graph, DEV→QAS→PRD sequence, transport plan, manual-step checklist with owners, test plan, rollback plan and a go/no-go gate, from user-supplied note metadata. Never connects to SAP. Contains no SAP Note text.

[![CI](https://github.com/Ajayprakashk7/sap-note-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/Ajayprakashk7/sap-note-workbench/actions/workflows/ci.yml) [![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## Why

SNOTE implements corrections inside one system. It does not plan the whole change: prerequisite chains across a landscape, conflicts, kernel/component minima per system, manual steps with owners, transport grouping, test scope, downtime/restart windows, rollback — that lives in spreadsheets and memory, and forgotten manual steps are the classic failure. sap-patch-guard tracks *which* notes apply and how old they are; this workbench plans *how to implement* a chosen set safely.


## Hundreds of notes?

Native SNOTE Batch Processing batches execution; the bottleneck is deciding which notes may enter a batch. This tool prepares waves for native SNOTE Batch Processing — it is not a replacement implementation engine and never implements anything itself. The bulk funnel: relevance filter -> superseded/SP pruning (per system; DEV inclusion never prunes QAS/PRD; an obsolete version that is implemented is never pruned) -> compatibility matrix (every note x system, prerequisite completion requires exact version + exact system, unknown never compatible) -> automatic-candidate gate (manual/unknown activity, missing SNOTE applicability, locked objects and unready TCI are excluded) -> waves in topological order (never re-sorted by risk/component) -> manual activities register (transportable consolidated across notes; nontransportable repeated per system, never consolidated across systems) -> exception-only human review.

The original 120-note fictional input is retained and its output regenerated under v1.3.1: 120 unique, 1 pruned, 0 automatic candidates, 0 waves, 119 exceptions and 222 scoped manual review activities. Effort estimate is withheld; see [review gate](docs/review-gate.md).

## Quickstart (<60s, clone-and-run; npm not yet published)

```bash
git clone https://github.com/Ajayprakashk7/sap-note-workbench
cd sap-note-workbench && npm ci --ignore-scripts && npm run build
node dist/cli.js plan examples/sample --as-of 2026-12-30 --out examples --name sample-report
```

To start your own input directory, run `node dist/cli.js init input`. Replace the fictional rows in `notes.csv` (including prerequisites and manual steps), `systems.csv` and `implemented.csv`, then run `node dist/cli.js plan input`. Omitting the directory writes to the current directory. Existing ordinary templates are protected unless you pass `--force`. Symlinks (including dangling links), multiply-linked files and directories are refused; use a dedicated writable directory on a filesystem supporting hard links. The single DEV example is intentionally incomplete and cannot establish readiness. Use a fresh directory because JSON notes and systems take precedence over CSV.

Real output on the fictional sample:

```
Verdict: NO-GO  notes: 4  findings: 22 (critical 12)
Order: 3001001 -> 3001002 -> 3001003 -> 3001004
Bulk: 4 unique, 0 pruned, 0 ready in 0 wave(s), 3 blocked, 4 exceptions for human review
Manual review activities: 9 scoped; effort estimate withheld
  CRITICAL NW003 note 3001004: Conflicts with 3001002, which is also in the plan
  CRITICAL NW013 note 3001002: Kernel 7.89 below minimum 7.93
  CRITICAL NW016 note 3001003: S4CORE 107/2 below minimum 107/4
```

All `init`, `plan --out`, and `import --out` writers reject symbolic-link directories (including intermediate components), symbolic-link/dangling members, multiply-linked files and nonregular members. Standard macOS system aliases `/tmp` and `/var` are resolved only to their exact `/private` targets. Use a dedicated trusted directory; path identity checks are not a lock against concurrent or malicious local filesystem changes. For local report packs, `--name` must start with a letter or digit and contain only letters, digits, dots, underscores or hyphens (up to 128 characters). Existing ordinary report files may be replaced. All destinations are checked before output, staged, and published individually (not an atomic multi-file transaction). Never run writers concurrently in the same directory; after an interruption inspect the pack before use. DOT contains raw note and prerequisite metadata, including with `--anonymise`; do not share without review.

With `--out`, the pack includes `<name>-graph.dot`. For the sample, render it with `dot -Tsvg examples/sample-report-graph.dot -o graph.svg` (Graphviz optional). Arrows run from prerequisite to dependent and show any required version. Each note number appears once. Red nodes indicate a block in at least one system or a declared conflict between input notes. Octagons mark both sides of a conflict. Review-only waves are advisory. “No wave” also covers prerequisites outside the input list.

Full evidence pack: [examples/sample-report.md](examples/sample-report.md) (MD/HTML/JSON with input SHA-256 hashes).

## Getting the data (no manual metadata typing)

There is no supported public SAP Notes API, and this tool never connects to SAP or handles credentials. Export the lists SAP already gives you — SE16N `CWBNTCUST`/`CWBNTHEAD` (implemented + PRSTATUS), `CVERS` (component/SP), System Recommendations Excel (candidate notes), System > Status / `disp+work -V` (kernel) — then convert:

```bash
node dist/cli.js import examples/imports --out input --system DEV:DEV --system QAS:QAS --system PRD:PRD
node dist/cli.js plan input --out evidence --name note-plan
```

The importer handles ALV title rows, `sep=`, tab/semicolon/comma/pipe, leading zeros and SAP header variants (NUMM/VERSNO/PRSTATUS, COMPONENT/RELEASE/EXTRELEASE), writes `notes.json`/`systems.json`/`implemented.csv` plus a mapping report flagging unknown columns and fields no export could prove (manual activities, prerequisites, applicability stay unknown — never invented). Full source-by-source research, S-user limits and RFC risks: [docs/fetching-data.md](docs/fetching-data.md).

## Inputs (metadata only — never paste SAP Note body text)

`notes.json|csv`: note, version, component, priority, prerequisites (exact-version form `3001001:3`), conflicts, supersedes, correctionInstructions, manualPre/manualPost (`;`-separated; mark `[transportable]`/`[nontransportable]` to override classification), manualActivityStatus (`none|required|unknown`; missing = unknown), snoteApplicability (`applicable|not-applicable|unknown`; missing = unknown), lockedObjects, objects (`PROG:ZX;TABL:ZT`), kernelMin, componentMin (`S4CORE:107/4`), downtime, restart, tci, tciReady, reversible, status, supersededBy, includedIn, componentMax.
`systems.json|csv`: sid, role (DEV/QAS/PRD), kernel, components.
`implemented.csv|json` (optional), `config.json` (optional: baseline accepted risks with expiry, owner mapping). See [docs/input-contract.md](docs/input-contract.md).

## Rules NW000–NW024

Missing input = INCOMPLETE (never OK) · duplicate metadata · missing prerequisite · conflict · superseded note in plan · missing component · empty metadata · irreversible · downtime · restart · TCI/SPAM · prerequisite cycle · no DEV · kernel below minimum / unknown · component below minimum / unknown · object collision · no test objects · NW019 obsolete version implemented (never pruned) · NW023 locked objects · NW024 TCI package not ready. Verdicts GO / GO-WITH-CAUTION / NO-GO / INCOMPLETE; CI exits 0/1/2.

## Library

```ts
import { loadInput, loadConfig, plan, renderMarkdown } from "sap-note-workbench";
const p = plan(loadInput("exports"), "2026-12-30", loadConfig("exports"));
console.log(p.verdict, p.order);
```

## Contributing

Good first issues are labelled; see [CONTRIBUTING.md](CONTRIBUTING.md). Fictional fixtures only, no SAP Note text, no employer/client data.
