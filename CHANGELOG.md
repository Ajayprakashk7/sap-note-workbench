# Changelog

## 1.2.0
- Friday P0 fixes: obsolete-but-implemented versions are never pruned (NW019, disposition exception); prerequisite/implemented completion requires exact version + exact system (`prerequisites: ["3001001:3"]`); SP inclusion (`includedIn`) is per system — DEV inclusion never prunes QAS/PRD, pruning requires all systems; waves are contiguous topological-order chunks for native SNOTE Batch Processing (no risk/component resort; this tool prepares waves, SNOTE implements — not a replacement engine); manual/unknown activity, missing SNOTE applicability, locked objects (NW023) and unready TCI (NW024) are excluded from automatic candidates (new fields `manualActivityStatus`, `snoteApplicability`, `lockedObjects`, `tciReady`; missing = unknown); nontransportable manual steps are registered per system and never consolidated across systems (`[transportable]`/`[nontransportable]` markers). 51 tests.

## 1.1.0
- Bulk funnel for hundreds of notes: dedupe, relevance/obsolete/superseded/already-implemented/included-in-SP pruning, note x system compatibility matrix, consolidated manual-activities register with CSV checklist, wave planning with TCI candidates, exception-only review, executive summary with labelled effort estimate. 120-note fictional sample, 500-note performance test. See docs/research.md.


## 1.0.0
- Prerequisite/conflict graph, sequence, transport plan, checklist, test plan, rollback, go/no-go, evidence pack, anonymiser, baseline, diff.
