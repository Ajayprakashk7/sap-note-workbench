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
2. **Superseded-by-SP/TCI detection** — `includedIn: COMP:level` vs current and target SP
   (`targetComponents`): already-included or defer-to-SP notes are pruned, not implemented.
   Obsolete/superseded/already-implemented/duplicate rows pruned with reasons.
3. **Compatibility precheck before DEV** — note × system matrix (kernel, component min/max
   validity, conflicts, missing prerequisites): compatible / blocked / unknown / implemented / pruned.
   Unknown is never treated as compatible.
4. **Bundle into waves** — compatible notes grouped by risk then component (wave size
   configurable, default 25), TCI candidates flagged, per-wave manual load + effort estimate.
   Waves map to SNOTE batch implementation runs / one transport set per wave.
5. **Manual-activity consolidation** — identical pre/post steps across notes deduplicated
   into one register entry with all linked notes, grouped by owner/type, blocking (pre) vs
   non-blocking, effort estimate, CSV checklist export. One customizing entry done once,
   evidenced once, instead of rediscovered per note.
6. **Exception-only human review** — humans review only blocked/unknown/manual-heavy/
   irreversible/downtime notes; everything pruned or wave-ready needs no per-note reading.

## Time model (honest estimate, not a measured saving)

Defaults, tunable via `config.effort`: 30 min human review per note one-by-one;
funnel = 30 min per exception + 5 min batch handling per ready note + 60 min wave
overhead + 30 min per consolidated manual activity. Manual effort one-by-one counts every
raw step; funnel counts each consolidated activity once. On the fictional 120-note sample
(`examples/bulk/`): 25 pruned, 91 ready in 4 waves, 15 exceptions, estimate 88h vs 21.1h.
Real savings depend on metadata quality and how many notes are genuinely relevant;
the model is printed in every report so it can be challenged and tuned.
