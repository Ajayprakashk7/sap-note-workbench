# sap-note-workbench

![sap-note-workbench](assets/readme-banner.png)

**Make SAP Note implementation easy — before you touch SNOTE.** Offline planning workbench: prerequisite/conflict graph, DEV→QAS→PRD sequence, transport plan, manual-step checklist with owners, test plan, rollback plan and a go/no-go gate, from user-supplied note metadata. Never connects to SAP. Contains no SAP Note text.

[![CI](https://github.com/Ajayprakashk7/sap-note-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/Ajayprakashk7/sap-note-workbench/actions/workflows/ci.yml) [![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## Why

SNOTE implements corrections inside one system. It does not plan the whole change: prerequisite chains across a landscape, conflicts, kernel/component minima per system, manual steps with owners, transport grouping, test scope, downtime/restart windows, rollback — that lives in spreadsheets and memory, and forgotten manual steps are the classic failure. sap-patch-guard tracks *which* notes apply and how old they are; this workbench plans *how to implement* a chosen set safely.


## Hundreds of notes?

SNOTE batches execution; the bottleneck is deciding which notes. The bulk funnel: relevance filter -> superseded-by-SP/TCI pruning -> compatibility matrix (every note x system, unknown never compatible) -> waves of compatible notes (TCI candidates flagged) -> manual activities consolidated across notes by owner -> exception-only human review.

120-note fictional sample (`examples/bulk`): 25 pruned with reasons, 91 ready in 4 waves, 4 blocked, 15 exceptions, 4 consolidated manual activities. Time model is an estimate, printed in every report: 88h one-by-one vs 21.1h funnel. 500 notes planned in 36ms.

## Quickstart (<60s, clone-and-run; npm not yet published)

```bash
git clone https://github.com/Ajayprakashk7/sap-note-workbench
cd sap-note-workbench && npm install && npm run build
node dist/cli.js plan examples/sample --as-of 2026-12-30 --out examples --name sample-report
```

Real output on the fictional sample:

```
Verdict: NO-GO  notes: 4  findings: 7 (critical 3)
Order: 3001001 -> 3001002 -> 3001003 -> 3001004
  CRITICAL NW003 note 3001004: Conflicts with 3001002, which is also in the plan
  CRITICAL NW013 note 3001002: Kernel 7.89 below minimum 7.93
  CRITICAL NW016 note 3001003: S4CORE 107/2 below minimum 107/4
```

Full evidence pack: [examples/sample-report.md](examples/sample-report.md) (MD/HTML/JSON with input SHA-256 hashes).

## Inputs (metadata only — never paste SAP Note body text)

`notes.json|csv`: note, version, component, priority, prerequisites, conflicts, supersedes, correctionInstructions, manualPre/manualPost (`;`-separated), objects (`PROG:ZX;TABL:ZT`), kernelMin, componentMin (`S4CORE:107/4`), downtime, restart, tci, reversible.
`systems.json|csv`: sid, role (DEV/QAS/PRD), kernel, components.
`implemented.csv|json` (optional), `config.json` (optional: baseline accepted risks with expiry, owner mapping). See [docs/input-contract.md](docs/input-contract.md).

## Rules NW000–NW018

Missing input = INCOMPLETE (never OK) · duplicate metadata · missing prerequisite · conflict · superseded note in plan · missing component · empty metadata · irreversible · downtime · restart · TCI/SPAM · prerequisite cycle · no DEV · kernel below minimum / unknown · component below minimum / unknown · object collision · no test objects. Verdicts GO / GO-WITH-CAUTION / NO-GO / INCOMPLETE; CI exits 0/1/2.

## Library

```ts
import { loadInput, loadConfig, plan, renderMarkdown } from "sap-note-workbench";
const p = plan(loadInput("exports"), "2026-12-30", loadConfig("exports"));
console.log(p.verdict, p.order);
```

## Contributing

Good first issues are labelled; see [CONTRIBUTING.md](CONTRIBUTING.md). Fictional fixtures only, no SAP Note text, no employer/client data.
