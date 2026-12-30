# Evidence-gate review candidate (not released)

This isolated review change makes the importer a conservative **preparation** aid. It is not an SAP Note Assistant replacement, an implementation approval, an API client, or proof of real-system compatibility. Do not run any supplied fixture against a customer landscape. Use only fictional data while validation remains open.

## What the native exports do and do not provide

| Authorized local export | What can be mapped | What is not proved |
|---|---|---|
| CWBNTCUST/CWBNTHEAD status plus versions | Exact note + SID + version, when unambiguous. Split status/version rows are joined only in the same SID. | An obsolete implemented version is not evidence of the requested exact completion. Missing status/version is blocked. |
| CVERS or component-information export | Explicit valid component release and SP level per SID. | Missing component data is not proof of absence; no missing/invalid SP is converted to zero. |
| System Recommendations list | Candidate metadata, per-system status and manual indicator if present. | Not a universal SNOTE applicability result or a completed manual-activity register. |
| System / kernel information | Valid explicitly supplied release value; patch recorded separately. | No inferred patch-level compatibility. |
| Actual Note Assistant review | Manually confirmed applicability, exact prerequisites, object locks, activity/risk scope. | Cannot be inferred from absence of CSV columns. |

Use CSV/TSV UTF-8, approved metadata only. Use SAP-supported export facilities appropriate to your release and installation. Do not paste SAP Note correction text, secrets, actual customer identifiers or credentials. The importer never connects to SAP. SAP documentation confirms Note Assistant handles prerequisite correction instructions, linked objects, native batch implementation, and manual-activity confirmation; System Recommendations provides landscape-specific recommendations depending on its managed-system setup.

Official references:
- https://support.sap.com/en/alm/solution-manager/integrated-tools/system-recommendations.html
- https://help.sap.com/docs/ABAP_PLATFORM_NEW/9d6aa238582042678952ab3b4aa5cc71/48b419cbfc096ff4e10000000a42189b.html
- https://help.sap.com/docs/ABAP_PLATFORM_NEW/9d6aa238582042678952ab3b4aa5cc71/5f309df0cf9f4dfc9a2f63c6c9769724.html
- https://help.sap.com/docs/ABAP_PLATFORM_NEW/9d6aa238582042678952ab3b4aa5cc71/653cfe0d861b450eb635145ef54ef18c.html
- https://help.sap.com/docs/ABAP_PLATFORM_NEW/9d6aa238582042678952ab3b4aa5cc71/48b41c49fc096ff4e10000000a42189b.html
- https://help.sap.com/docs/ABAP_PLATFORM_NEW/9d6aa238582042678952ab3b4aa5cc71/f22a3b2706b84200b775ea21f7f9a091.html

## Explicit reviewed input

Raw import is a staging step, not a GO decision. An authorized human may supply a **fictional** reviewed metadata record with all fields below. These are attestations about supplied data, not independent system verification.

```json
{
  "note": "9000001",
  "version": "1",
  "component": "SAP_BASIS",
  "correctionInstructions": 1,
  "objects": ["PROG:ZEXAMPLE"],
  "reviewedSystems": ["DEV", "QAS", "PRD"],
  "snoteApplicability": "applicable",
  "prerequisitesReviewed": true,
  "prerequisites": [],
  "conflicts": [],
  "manualActivityStatus": "none",
  "objectLockStatus": "clear",
  "tci": false,
  "downtime": false,
  "restart": false,
  "reversible": true
}
```

- `reviewedSystems` asserts that global note fields were checked for those exact SIDs. Missing or unreviewed scope stays unknown. Imported `systemEvidence` remains SID-specific and is not silently promoted to global. Conflicts block regardless of which row was first.
- `prerequisitesReviewed` must be explicitly true based on reviewer confirmation; each prerequisite has an exact version. Use `note:version`. A different version or another SID does not prove completion. Shared objects require independent sequencing review.
- `objectLockStatus` must explicitly be clear/unlocked/none; missing or unresolved locks are not safe. Required manual activities must have documented details. Mark transportability only after independent confirmation: `[transportable]` or `[nontransportable]`. Unknown applicability of manual steps remains for review; identical text from different notes is not evidence of identical work.
- `downtime`, `restart`, `tci` and `reversible` must be explicit booleans; an applicable TCI still requires explicit readiness. Nonreversible/downtime/restart notes require human review.
- Supply complete expected DEV/QAS/PRD scope. Exactly one DEV for this review candidate; no guessed roles. An optional `inventoryComplete: true` on each system is a human attestation that the component inventory is exhaustive. It is never set by CVERS importer automatically.
- Planned target support package levels do not prove present implementation. Component absence prunes only with explicit complete inventory.
- Scope validation is not authentication or approval. Use your organization's authorized change policy and SAP tooling.

## Output semantics and migration

- INCOMPLETE (exit 2) for missing, malformed or contradictory evidence. NO-GO (exit 1 default) for known blockers. No critical baseline suppression. These are planning signals, not permission to implement.
- On INCOMPLETE/NO-GO, `automaticCandidates` and `waves` are empty. Isolated otherwise-reviewed potential candidates may appear as `reviewCandidates` / `reviewWaves` only, and are not executable. Implementation/transport instructions are marked HOLD, transport and system sequences not released. A candidate with a shared/unverified dependency or object conflict is excluded.
- A nonzero import can still write a mapping report to a new private output directory for issue review. The plan hashes that report, config, canonical input and the source hash list. Source hashes are provenance claims from the local import, not signatures or proof of SAP origin.
- Effort savings are withheld whenever the plan gate is held. The old 120-note fixture had no explicit reviewed scope, so its 49 advertised candidates are not eligible under the new contract; all original files remain unchanged for audit comparison. A confirmed fully reviewed plan can generate a model estimate, not a measured saving.
- `--anonymise` only masks transport identifiers in Markdown/HTML. JSON/CSV and the remaining text are private. Never share actual reports without privacy review.

Real SAP field validation, usability, actual effort and supported release coverage remain unverified. This is a bounded isolated review patch; it does not release a new version.
