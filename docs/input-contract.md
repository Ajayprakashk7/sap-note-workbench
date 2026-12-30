> **Review candidate:** [the new evidence gate](review-gate.md) supersedes permissive legacy assumptions below. No approval is implied; use fictional data during review.

# Input contract

Metadata only. Never include SAP Note body text (copyright) or credentials.

See README for fields. Lists in CSV are `;`-separated. JSON accepts camelCase or snake_case keys. Unknown kernel/component levels are findings (NW014/NW015), never assumed OK.

## Bulk fields (v1.1.0+)
Notes: `status` (e.g. Obsolete), `supersededBy`, `includedIn` (`SAP_BASIS:758/9` = fix included in that SP),
`componentMax` (validity upper bound), `category`. Config: `usedComponents`, `usedObjects`,
`targetComponents` (planned SP levels), `waveSize`, `effort` {reviewMinutesPerNote, batchMinutesPerNote,
waveOverheadMinutes, manualMinutesPerActivity}. Bulk CSV/JSON import of hundreds of rows is supported;
duplicate note+version rows are deduplicated and reported.

## Safety fields (v1.2.0)

- `prerequisites`: exact-version form `"3001001:3"`. Completion counts only for that
  version in that system; a bare note number cannot prove exact completion.
- `manualActivityStatus`: `none|required|unknown`. Missing = unknown. Required/unknown
  notes are excluded from automatic candidates for native SNOTE Batch Processing.
- `snoteApplicability`: `applicable|not-applicable|unknown`. Missing = unknown and excluded.
- `lockedObjects`: list; any locked object excludes the note from automatic candidates.
- `tciReady`: must be `true` for a TCI note to be an automatic candidate.
- `includedIn` is evaluated per system; pruning requires inclusion/target-SP deferral in
  ALL systems (`targetComponents` = landscape target, or `targetComponentsBySystem` per SID).
- Manual steps: `[transportable]` / `[nontransportable]` markers override classification.
  Nontransportable steps are registered per system, never consolidated across systems.
- An obsolete version that appears in `implemented` is never pruned (NW019).

## Imported inputs (v1.3.0)

`sap-note-workbench import <export-dir> --out <input-dir>` converts ALV exports
(CWBNTCUST/CWBNTHEAD, CVERS, System Recommendations, system/kernel info) into
the files above plus `import-report.md|json`. See docs/fetching-data.md.
