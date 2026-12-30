# Research: handling hundreds of SAP Notes (checked 2026-12-30)

## What real BASIS practice does

- **SNOTE batch processing** exists: batch identification by type/release date, batch
  implementation of many notes with prerequisite identification, background jobs, and a
  dashboard where manual activities are processed/confirmed per note before the automatic
  corrections job runs. So execution can be batched — the bottleneck is deciding *which*
  notes, in what order, with what manual work. Source: SAP Community, "Batch Processing:
  Automation of SAP Notes" https://community.sap.com:443/t5/enterprise-resource-planning-blog-posts-by-sap/batch-processing-automation-of-sap-notes/ba-p/13555395
- **TCI (Transport-Based Correction Instructions)** deliver larger corrections as packages
  imported via SPAM/Note Assistant, integrated with the upgrade process and automatically
  re-implemented with the next support package. TCI notes should be planned like mini
  support packages, not quick fixes. Source: SAP Support, "Note Assistant"
  https://support.sap.com/en/my-support/knowledge-base/note-assistant.html
- **Support packages supersede notes.** SPs bundle many corrections per component; stacks
  are the tested combination, planned in Maintenance Planner and imported with SPAM/SUM.
  A note whose fix is already in your current (or target) SP must not be implemented.
  Notes are a bridge; staying current on stacks clears the backlog.
- **Relevance is calculated, not guessed.** Solution Manager System Recommendations and
  Maintenance Planner calculate recommended notes per system from landscape data (LMDB);
  System Recommendations additionally covers HANA/platform notes and integrates ChaRM and
  change-impact analysis. A note only applies if the affected component/version is present
  (and used). Sources: https://www.layersevensecurity.com/analyzing-security-notes-with-sap-maintenance-planner/
- **Monthly Security Patch Day** (second Tuesday): HotNews/high first, decision per note
  (apply/mitigate/risk-accept) with an audit trail; implement DEV→QAS→PRD, never PRD directly.
- **ChaRM** tracks the change centrally; evidence packs from this tool attach to the change.

## The funnel this product encodes

1. **Relevance filter** — component installed/used, affected objects used (`usedComponents`, `usedObjects`).
2. **Superseded-by-SP/TCI detection** — `includedIn: COMP:level` checked per system:
   a note is pruned only when included (or deferred to target SP) in ALL systems;
   DEV inclusion never prunes QAS/PRD work. Obsolete/superseded/already-implemented
   (exact version, all systems)/duplicate rows pruned with reasons — except an obsolete
   version that is implemented, which is never pruned and needs explicit disposition.
3. **Compatibility precheck before DEV** — note × system matrix (kernel, component min/max
   validity, conflicts, SNOTE applicability, locked objects, TCI readiness, prerequisites):
   compatible / blocked / unknown / implemented / included / pruned. Prerequisite completion
   requires the exact version in the exact system (`prerequisites: ["3001001:3"]`).
   Unknown is never treated as compatible.
4. **Automatic-candidate gate + waves for native SNOTE Batch Processing** — only notes with
   manual activity explicitly `none`, SNOTE applicability explicitly `applicable`, no locked
   objects, ready TCI (if TCI) and automatic/exact-completed prerequisites enter a wave.
   Waves are contiguous chunks of the topological order (wave size configurable, default 25),
   never re-sorted by risk/component, so prerequisites stay in the same or an earlier wave.
   Waves are input lists for native SNOTE Batch Processing in DEV; this tool prepares and
   evidences the decision, SNOTE implements — it is not a replacement engine.
5. **Manual-activity register** — transportable steps (e.g. customizing) deduplicated across
   notes into one DEV register entry with all linked notes; nontransportable steps (report
   runs, restarts, number ranges, verification) repeated per system and never consolidated
   across systems. Grouped by owner/type/system, blocking (pre) vs non-blocking, effort
   estimate, CSV checklist export. `[transportable]`/`[nontransportable]` markers override
   the conservative classifier (unknown steps repeat per system).
6. **Exception-only human review** — humans review only blocked/unknown/manual/unknown-activity/
   missing-applicability/locked/unready-TCI/irreversible/downtime/obsolete-implemented notes;
   pruned and automatic-candidate notes need no per-note reading.

## Time model (honest estimate, not a measured saving)

Defaults, tunable via `config.effort`: 30 min human review per note one-by-one;
funnel = 30 min per exception + 5 min native SNOTE Batch Processing handling per automatic candidate + 60 min wave
overhead + 30 min per consolidated manual activity. Manual effort one-by-one counts every
raw step; funnel counts each register activity once (nontransportable per system). On the fictional 120-note sample
(`examples/bulk/`): 25 pruned, 49 automatic candidates in 2 waves, 52 exceptions, estimate 88h vs 37.1h.
Real savings depend on metadata quality and how many notes are genuinely relevant;
the model is printed in every report so it can be challenged and tuned.
