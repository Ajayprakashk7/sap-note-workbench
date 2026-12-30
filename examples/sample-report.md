# SAP Note implementation plan

**Verdict: NO-GO** · as of 2026-12-30 · offline metadata only, no SAP Note text, no SAP connection

## Executive summary (bulk funnel)

- Notes: 4 unique (4 imported, 0 duplicates removed) · automatic candidates for native SNOTE Batch Processing: 0 · blocked: 3 · unknown compatibility: 0 · manual-heavy: 0 · pruned: 0 · waves: 0
- Estimated effort: 3.5h one-by-one vs 5.5h funnel (saved ~0h). Estimate only: 30 min human review/note one-by-one vs exception-only review + 5 min/note native SNOTE Batch Processing handling + wave overhead; manual effort 30 min/consolidated activity (nontransportable steps counted per system). Tune via config.effort. Not a measured saving.

## Funnel

- imported: 4 remaining (0 removed)
- deduplicated: 4 remaining (0 removed)
- relevance + superseded/SP + implemented pruning (obsolete-but-implemented kept): 4 remaining (0 removed)

## Compatibility matrix summary (note x system, pre-DEV check)

- blocked: 5 cells
- compatible: 6 cells
- implemented: 1 cells

## Waves for native SNOTE Batch Processing (topological order preserved; this tool prepares waves, SNOTE implements — it is not a replacement engine)

- none

## Manual activities register (transportable consolidated across notes; nontransportable per system, never across systems)

- owner developer: 3 activities (0 blocking), 3 note-links, ~1.5h
- owner functional-team: 4 activities (1 blocking), 4 note-links, ~2h

- [ ] MA-1 (post, DEV, nontransportable) Run report ZEXAMPLE_SETUP in DEV · owner: developer · type: report-run · notes: 3001001
- [ ] MA-2 (post, PRD, nontransportable) Run report ZEXAMPLE_SETUP in DEV · owner: developer · type: report-run · notes: 3001001
- [ ] MA-3 (post, QAS, nontransportable) Run report ZEXAMPLE_SETUP in DEV · owner: developer · type: report-run · notes: 3001001
- [ ] MA-4 (post, DEV, nontransportable) Verify customizing table content ZEXAMPLE_CUST · owner: functional-team · type: customizing · notes: 3001003
- [ ] MA-5 (post, PRD, nontransportable) Verify customizing table content ZEXAMPLE_CUST · owner: functional-team · type: customizing · notes: 3001003
- [ ] MA-6 (post, QAS, nontransportable) Verify customizing table content ZEXAMPLE_CUST · owner: functional-team · type: customizing · notes: 3001003
- [ ] MA-7 (pre, blocking, DEV, transportable) Create customizing entry in ZEXAMPLE_CUST · owner: functional-team · type: customizing · notes: 3001002

## Exceptions — human review only for these

- 3001001 v3: manual activity required — process/confirm manually in SNOTE, not an automatic candidate
- 3001002 v1: manual activity required — process/confirm manually in SNOTE, not an automatic candidate; kernel 7.89 < 7.93
- 3001003 v2: manual activity required — process/confirm manually in SNOTE, not an automatic candidate; S4CORE 107/2 < 107/4; prerequisite 3001002 is not an automatic candidate and exact-version completion in DEV is not proved; irreversible
- 3001004 v1: conflicts with 3001002 in set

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

- [ ] (implementation (DEV)) note 3001001 — Implement individually in SNOTE in DEV (not an automatic candidate — see exceptions), assign transport, review object changes · owner: basis-team · evidence: SNOTE status + transport
- [ ] (post-implementation (DEV)) note 3001001 — Run report ZEXAMPLE_SETUP in DEV · owner: developer · evidence: screenshot/log per system (nontransportable)
- [ ] (post-implementation (QAS)) note 3001001 — Run report ZEXAMPLE_SETUP in DEV [repeat in QAS: nontransportable, never consolidated across systems] · owner: developer · evidence: screenshot/log in QAS
- [ ] (post-implementation (PRD)) note 3001001 — Run report ZEXAMPLE_SETUP in DEV [repeat in PRD: nontransportable, never consolidated across systems] · owner: developer · evidence: screenshot/log in PRD
- [ ] (transport) note 3001001 — Release transport, import QAS, retest; import PRD only after QAS sign-off. Never run SNOTE in QAS/PRD · owner: basis-team · evidence: STMS import log RC=0/4
- [ ] (pre-implementation (DEV)) note 3001002 — Create customizing entry in ZEXAMPLE_CUST · owner: functional-team · evidence: screenshot/log + transport entry (transportable)
- [ ] (implementation (DEV)) note 3001002 — Implement individually in SNOTE in DEV (not an automatic candidate — see exceptions), assign transport, review object changes · owner: basis-team · evidence: SNOTE status + transport
- [ ] (transport) note 3001002 — Release transport, import QAS, retest; import PRD only after QAS sign-off. Never run SNOTE in QAS/PRD · owner: basis-team · evidence: STMS import log RC=0/4
- [ ] (post-import) note 3001002 — Restart system in agreed window, verify work processes and jobs · owner: basis-team · evidence: SM50/SM37 check
- [ ] (pre-implementation (DEV)) note 3001003 — Import ready TCI package via SPAM, then implement in SNOTE · owner: basis-team · evidence: SPAM log
- [ ] (implementation (DEV)) note 3001003 — Implement individually in SNOTE in DEV (not an automatic candidate — see exceptions), assign transport, review object changes · owner: basis-team · evidence: SNOTE status + transport
- [ ] (post-implementation (DEV)) note 3001003 — Verify customizing table content ZEXAMPLE_CUST · owner: functional-team · evidence: screenshot/log per system (nontransportable)
- [ ] (post-implementation (QAS)) note 3001003 — Verify customizing table content ZEXAMPLE_CUST [repeat in QAS: nontransportable, never consolidated across systems] · owner: functional-team · evidence: screenshot/log in QAS
- [ ] (post-implementation (PRD)) note 3001003 — Verify customizing table content ZEXAMPLE_CUST [repeat in PRD: nontransportable, never consolidated across systems] · owner: functional-team · evidence: screenshot/log in PRD
- [ ] (transport) note 3001003 — Release transport, import QAS, retest; import PRD only after QAS sign-off. Never run SNOTE in QAS/PRD · owner: basis-team · evidence: STMS import log RC=0/4
- [ ] (implementation (DEV)) note 3001004 — Implement individually in SNOTE in DEV (not an automatic candidate — see exceptions), assign transport, review object changes · owner: basis-team · evidence: SNOTE status + transport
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
- Manual steps: reverse customizing/table-content changes from recorded before-values in the checklist evidence; nontransportable steps must be reversed per system.
- If PRD import fails mid-sequence: stop, do not import later transports, assess with sap-import-guard before retrying.

## Input hashes (SHA-256)

- notes.json: `8e5f7a3703bc25c7df587cbcc46eb2895b88cc2acfae118aba3372531af43227`
- systems.json: `f38e581da14f016289c624be431bb5e99a6b68af265c1b98d1f44678661ce68b`
- implemented.csv: `ceb26ecd15b944bf30fe7a8fbf2e77636e37d6d16cb984d85e05a9d100a456da`
