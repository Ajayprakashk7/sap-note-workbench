# SAP Note implementation plan

**Verdict: NO-GO** · as of 2026-12-30 · offline metadata only, no SAP Note text, no SAP connection

## Executive summary (bulk funnel)

- Notes: 4 unique (4 imported, 0 duplicates removed) · ready: 1 · blocked: 3 · unknown compatibility: 0 · manual-heavy: 0 · pruned: 0 · waves: 1
- Estimated effort: 3.5h one-by-one vs 4.1h funnel (saved ~0h). Estimate only: 30 min human review/note one-by-one vs exception-only review + 5 min/note batch handling + wave overhead; manual effort 30 min/consolidated activity. Tune via config.effort. Not a measured saving.

## Funnel

- imported: 4 remaining (0 removed)
- deduplicated: 4 remaining (0 removed)
- relevance + superseded/SP + implemented pruning: 4 remaining (0 removed)

## Compatibility matrix summary (note x system, pre-DEV check)

- blocked: 5 cells
- compatible: 6 cells
- implemented: 1 cells

## Waves (bundle compatible notes; TCI candidates flagged)

- **WAVE-1** risk=medium components=SAP_BASIS notes=1 manual=1 tci=0 est=1.6h: 3001001

## Manual activities register (consolidated across notes)

- owner developer: 1 activities (0 blocking), 1 note-links, ~0.5h
- owner functional-team: 2 activities (1 blocking), 2 note-links, ~1h

- [ ] MA-1 (post) Run report ZEXAMPLE_SETUP in DEV · owner: developer · type: report-run · notes: 3001001
- [ ] MA-3 (post) Verify customizing table content ZEXAMPLE_CUST · owner: functional-team · type: customizing · notes: 3001003
- [ ] MA-2 (pre, blocking) Create customizing entry in ZEXAMPLE_CUST · owner: functional-team · type: customizing · notes: 3001002

## Exceptions — human review only for these

- 3001002: kernel 7.89 < 7.93
- 3001003: S4CORE 107/2 < 107/4; irreversible
- 3001004: conflicts with 3001002 in set

## Implementation order (prerequisites first)

1. Note 3001001
2. Note 3001002
3. Note 3001003
4. Note 3001004

## Findings

- **MEDIUM NW009** note 3001002: Requires system restart after implementation
- **HIGH NW007** note 3001003: Marked irreversible — rollback is restore/forward-fix only
- **MEDIUM NW010** note 3001003: TCI note — SPAM import of the TCI package precedes SNOTE implementation
- **CRITICAL NW003** note 3001004: Conflicts with 3001002, which is also in the plan
- **CRITICAL NW013** note 3001002 @DEV: Kernel 7.89 below minimum 7.93
- **CRITICAL NW016** note 3001003 @DEV: S4CORE 107/2 below minimum 107/4
- **MEDIUM NW017** note 3001002: Object PROG:ZEXAMPLE_A also touched by 3001001 — implement in plan order, retest both

## Sequence by system

- **DEV (DEV)**: 3001002, 3001003, 3001004
- **QAS (QAS)**: 3001001, 3001002, 3001003, 3001004
- **PRD (PRD)**: 3001001, 3001002, 3001003, 3001004

## Transport plan

- anon-1671c4c930 [S4CORE] workbench + TCI (SPAM first): notes 3001003
- anon-11959fe00b [SAP_BASIS] workbench: notes 3001001, 3001002, 3001004

## Manual-step checklist

- [ ] (implementation (DEV)) note 3001001 — Download signed note, implement in SNOTE in DEV, assign transport, review object changes · owner: basis-team · evidence: SNOTE status + transport
- [ ] (post-implementation (DEV)) note 3001001 — Run report ZEXAMPLE_SETUP in DEV · owner: developer · evidence: screenshot/log + transport entry
- [ ] (transport) note 3001001 — Release transport, import QAS, retest; import PRD only after QAS sign-off. Never run SNOTE in QAS/PRD · owner: basis-team · evidence: STMS import log RC=0/4
- [ ] (pre-implementation (DEV)) note 3001002 — Create customizing entry in ZEXAMPLE_CUST · owner: functional-team · evidence: screenshot/log + transport entry
- [ ] (implementation (DEV)) note 3001002 — Download signed note, implement in SNOTE in DEV, assign transport, review object changes · owner: basis-team · evidence: SNOTE status + transport
- [ ] (transport) note 3001002 — Release transport, import QAS, retest; import PRD only after QAS sign-off. Never run SNOTE in QAS/PRD · owner: basis-team · evidence: STMS import log RC=0/4
- [ ] (post-import) note 3001002 — Restart system in agreed window, verify work processes and jobs · owner: basis-team · evidence: SM50/SM37 check
- [ ] (pre-implementation (DEV)) note 3001003 — Import TCI package via SPAM, then implement in SNOTE · owner: basis-team · evidence: SPAM log
- [ ] (implementation (DEV)) note 3001003 — Download signed note, implement in SNOTE in DEV, assign transport, review object changes · owner: basis-team · evidence: SNOTE status + transport
- [ ] (post-implementation (DEV)) note 3001003 — Verify customizing table content ZEXAMPLE_CUST · owner: functional-team · evidence: screenshot/log + transport entry
- [ ] (transport) note 3001003 — Release transport, import QAS, retest; import PRD only after QAS sign-off. Never run SNOTE in QAS/PRD · owner: basis-team · evidence: STMS import log RC=0/4
- [ ] (implementation (DEV)) note 3001004 — Download signed note, implement in SNOTE in DEV, assign transport, review object changes · owner: basis-team · evidence: SNOTE status + transport
- [ ] (transport) note 3001004 — Release transport, import QAS, retest; import PRD only after QAS sign-off. Never run SNOTE in QAS/PRD · owner: basis-team · evidence: STMS import log RC=0/4

## Test plan

- note 3001001 · PROG:ZEXAMPLE_A: Unit/regression test of changed code path + symptom reproduction
- note 3001001 · TABL:ZEXAMPLE_T: Dictionary activation check + dependent program smoke test
- note 3001002 · CLAS:ZCL_EXAMPLE: Unit/regression test of changed code path + symptom reproduction
- note 3001002 · PROG:ZEXAMPLE_A: Unit/regression test of changed code path + symptom reproduction
- note 3001003 · TABL:ZEXAMPLE_T2: Dictionary activation check + dependent program smoke test
- note 3001004 · PROG:ZEXAMPLE_B: Unit/regression test of changed code path + symptom reproduction

## Flags

- Downtime: none
- Restart: 3001002
- TCI: 3001003
- Irreversible: 3001003

## Rollback plan

- Before DEV implementation: record note versions and object versions; ensure transports are not yet released.
- Note 3001001: de-implement via SNOTE reset in DEV, transport the reset through QAS/PRD in reverse order.
- Note 3001002: de-implement via SNOTE reset in DEV, transport the reset through QAS/PRD in reverse order.
- Note 3001004: de-implement via SNOTE reset in DEV, transport the reset through QAS/PRD in reverse order.
- Note 3001003: IRREVERSIBLE — rollback is system restore or forward-fix note only; get explicit approval.
- Manual steps: reverse customizing/table-content changes from recorded before-values in the checklist evidence.
- If PRD import fails mid-sequence: stop, do not import later transports, assess with sap-import-guard before retrying.

## Input hashes (SHA-256)

- notes.json: `79eccf2a89bd06c3dfb4c592fe05af48edaa2515f3b37313f0f1c1d3fa2d36ab`
- systems.json: `f38e581da14f016289c624be431bb5e99a6b68af265c1b98d1f44678661ce68b`
- implemented.csv: `ceb26ecd15b944bf30fe7a8fbf2e77636e37d6d16cb984d85e05a9d100a456da`
