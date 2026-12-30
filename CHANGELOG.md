# Changelog

## 1.3.1 — reliability and safety patch
- Require exact, per-system status, version and reviewed dependency/manual evidence; incomplete or contradictory evidence blocks GO.
- Keep independently reviewed candidate waves advisory only; no automatic sequence or effort estimate when whole-plan evidence is held. Critical blockers cannot be suppressed by baseline.
- Updated fictional sample and bulk evidence; 87 tests passed on Mac and Linux including fail-closed regressions. Experimental offline planning aid only; no real SAP certification.

## 1.3.0
- `import` command: converts real SAP export shapes into a workbench input dir + mapping report — SE16N CWBNTCUST/CWBNTHEAD implemented notes (PRSTATUS E/V/O/U/N/- mapped honestly; only E/V exact-implemented), CVERS component/SP, System Recommendations note list, System > Status / disp+work kernel banner. ALV title rows, sep=, tab/semicolon/comma/pipe, leading zeros, SAP header variants; unknown columns/fields flagged, THEMK and CWBNTVALID delivery-event IDs never invented into component/validity; roles never guessed from SID. Research in docs/fetching-data.md: no supported SAP Notes API (Note 3554766), S-user/manual steps, RFC_READ_TABLE risks; no SAP connection, no credential handling, no note body text. Fictional examples/imports. 58 tests.

## 1.2.0
- Friday P0 fixes: obsolete-but-implemented versions are never pruned (NW019, disposition exception); prerequisite/implemented completion requires exact version + exact system (`prerequisites: ["3001001:3"]`); SP inclusion (`includedIn`) is per system — DEV inclusion never prunes QAS/PRD, pruning requires all systems; waves are contiguous topological-order chunks for native SNOTE Batch Processing (no risk/component resort; this tool prepares waves, SNOTE implements — not a replacement engine); manual/unknown activity, missing SNOTE applicability, locked objects (NW023) and unready TCI (NW024) are excluded from automatic candidates (new fields `manualActivityStatus`, `snoteApplicability`, `lockedObjects`, `tciReady`; missing = unknown); nontransportable manual steps are registered per system and never consolidated across systems (`[transportable]`/`[nontransportable]` markers). 51 tests.

## 1.1.0
- Bulk funnel for hundreds of notes: dedupe, relevance/obsolete/superseded/already-implemented/included-in-SP pruning, note x system compatibility matrix, consolidated manual-activities register with CSV checklist, wave planning with TCI candidates, exception-only review, executive summary with labelled effort estimate. 120-note fictional sample, 500-note performance test. See docs/research.md.


## 1.0.0
- Prerequisite/conflict graph, sequence, transport plan, checklist, test plan, rollback, go/no-go, evidence pack, anonymiser, baseline, diff.
