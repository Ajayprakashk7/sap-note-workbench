> **Review candidate:** [the evidence-gate contract](review-gate.md) supersedes permissive import assumptions. Exported statuses are SID-specific; missing SP levels, conflicting evidence and unproved fields cannot authorize automatic candidates.

# Fetching the data: what is real, what needs an S-user (checked 2026-12-30)

Short answer: **there is no supported public SAP Notes API, and this tool does
not connect to SAP or handle credentials.** What it does instead: a human with
legitimate access exports the lists SAP already provides, and
`sap-note-workbench import` converts those exports into a plan input directory
with a mapping report. Unknown columns/fields are flagged, never invented.

```bash
sap-note-workbench import exports/ --out input/ --system DEV:DEV --system QAS:QAS --system PRD:PRD
sap-note-workbench plan input/ --out evidence --name note-plan
```

Name per-system exports `<SID>_cvers.tsv`, `<SID>_cwbnthead.tsv` (or pass
`--sid`), or include a System/SID column. Roles are never guessed from a SID.

## Source by source

| Data needed | Real source | Export shape the importer accepts | Still manual / S-user |
|---|---|---|---|
| Implemented notes + version + status per system | SE16N on `CWBNTCUST` (NUMM, PRSTATUS, NTSTATUS) joined mentally with `CWBNTHEAD` (NUMM, VERSNO, THEMK); view `CWBNTCOMP` combines them. `SCWB_API_GET_NOTES_IMPLEMENTED` is the Note Assistant API FM behind this. | TSV/CSV with NUMM/VERSNO/PRSTATUS (technical names or ALV labels) | Table display authorisation in each system; export per SID |
| PRSTATUS meaning | E = completely implemented, V = obsolete version implemented, O = obsolete (fix in SP level), U = incompletely implemented, N = can be implemented, `-` = cannot be implemented | Mapped by importer; only E/V count as exact-version implemented; O/U never do; V triggers NW019 disposition | — |
| Component release / SP level | SE16N `CVERS` (COMPONENT, RELEASE, EXTRELEASE); or System > Status > Component information; SPAM package level | CVERS TSV/CSV; `758` + `0000000002` becomes `758/2` | Export per SID |
| Kernel release / patch | System > Status, SM51 per instance, OS `disp+work -V`, `sapcontrol -function GetVersionInfo` | system-info CSV (System, Role, Kernel Release, Kernel Patch) or `<SID>_kernel.txt` banner text. Patch is reported; plan compares release (kernelMin e.g. `7.93`) | OS/GUI access per system |
| Candidate note list (security/HotNews/legal/performance) | Solution Manager **System Recommendations**: calculated per system from landscape data, detail view shows prerequisite notes, **Export** creates an Excel file of displayed notes; also SAP for Me / Support Portal Security Notes app | SysRec Excel saved as CSV: System, SAP Note, Version, Short Text, Affected Component, Priority, Category, Implementation Status, Manual Activity | S-user + SolMan managed-system setup; relevance categories are configurable (correction notes off by default) |
| Downloading notes + prerequisites + manual activities | **SNOTE** (Note Assistant): downloads signed notes over the support backbone, checks validity, pulls prerequisite notes, lists manual activities for confirmation. Batch Processing identifies/downloads/implements many notes and surfaces manual activities in the Batch Dashboard | SNOTE worklist / batch dashboard list exported as CSV if your release offers it; otherwise SysRec list + SNOTE confirmation | S-user-backed download setup in DEV; manual-activity confirmation is a human step in SNOTE — the importer only records a Yes/No flag if your export has one |
| Target stack / SP levels | **Maintenance Planner** (S-user): plan, then Download Stack XML / Stack Text / PDF / Export to Excel; stack.xml is consumed by SUM/SWPM | Use the Excel/text export to fill `config.targetComponents`; stack.xml itself is not parsed (it is a SUM input, not note metadata) | S-user; landscape data quality in LMDB/MP |
| Note validity (component/release/SP ranges), correction instructions, objects | Inside the downloaded note (SNOTE note display / correction instructions); tables `CWBNTVALID`/`CWBCIVALID` store delivery-event IDs (DEPAKID/DEALEID), decoded via `CWBDEHEAD`/`CWBCMPNT`; `CWBNTFIXED` = SP that delivers the fix | Importer flags CWBNTVALID IDs as opaque and does **not** invent validity; THEMK (application component) is not mapped as software component | Reading the note in SNOTE/portal with S-user. Note body text is SAP-copyrighted — never paste it into inputs |
| SAP Support Portal / SAP for Me API | SAP states no API is provided for SAP Notes (SAP Note 3554766, per SAP Community accepted answer, checked 2026-12-30). Unofficial tools use private portal APIs with S-user password/certificate — unsupported, may break, check SAP terms before any use | **Not used.** This tool will not ask for or store an S-user password/certificate | S-user in browser, human export |

## RFC / BAPI read-only options — and why they are not built in

Technically, a communication user could read `CWBNTCUST`/`CWBNTHEAD`/`CVERS`
via RFC (`RFC_READ_TABLE`, or a custom RFC-enabled FM wrapping
`SCWB_API_GET_NOTES_IMPLEMENTED`). Risks that make this an enterprise decision,
not a default in an offline tool:

- `RFC_READ_TABLE` is generic table disclosure: safety depends entirely on
  narrow `S_RFC` (function group SDTX / FM name) plus `S_TABU_DIS`/`S_TABU_NAM`
  restricted to the few tables needed, display activity only. Broad grants are
  a documented attack path (USR02, RFCDES, RSECTAB…).
- Credentials would have to live somewhere; this tool's promise is no
  credential handling. A customer-built extractor inside the landscape that
  writes the same CSV exports is the safer pattern — the importer consumes
  its output unchanged.
- RFC destinations, gateway ACLs (reginfo/secinfo) and audit logging (SM20)
  are landscape security controls; see sap-trust-graph for exposure checks.

## Honest limits

- Applicability, prerequisites, manual activities and locked objects are only
  proved by SNOTE in the actual system. Exports that lack them leave them
  **unknown**, and unknown notes are excluded from automatic SNOTE Batch
  Processing candidates. That is deliberate.
- A note contained in an SP but never downloaded may not appear in SNOTE/CWBNT*
  at all; PRSTATUS O / `includedIn` handling covers the downloaded case.
- Excel (.xlsx) is not parsed (zero dependencies): save SysRec/MP exports as
  CSV/TSV first. ALV title rows, `sep=`, semicolon/tab/comma/pipe delimiters,
  quoted cells and leading zeros are handled.

## Sources

- SAP Community, Batch Processing: Automation of SAP Notes — https://community.sap.com:443/t5/enterprise-resource-planning-blog-posts-by-sap/batch-processing-automation-of-sap-notes/ba-p/13555395
- SAP Help, System Recommendations select/display/export notes — https://help.sap.com/doc/saphelp_sm71_sp08/7.1.08/en-US/c2/1e90f718e841058db70cdbd425f436/content.htm?no_cache=true
- SAP Support, System Recommendations — https://support.sap.com/en/alm/solution-manager/integrated-tools/system-recommendations.html
- SAP Community, API to retrieve SAP OSS Notes (no API, Note 3554766) — https://community.sap.com/t5/technology-q-a/api-to-retrieve-sap-oss-notes/qaq-p/14367473
- TRM docs, engines (CWBNTCUST/CWBNTHEAD PRSTATUS values, CVERS fields) — https://docs.trmregistry.com/commons/engines/
- SAP Community, useful checks during EHP/SP implementation (CWBNTCOMP, CVERS) — https://community.sap.com/t5/technology-blog-posts-by-members/useful-checks-during-ehp-sp-implementation/ba-p/13345506
- TCodeSearch table structures CWBNTCUST / CWBNTHEAD / CWBNTVALID — https://www.tcodesearch.com/sap-tables/CWBNTCUST
- SAP Community blog, 7 methods to retrieve executable versions (SM51, System > Status, disp+work) — https://blogs.sap.com/2022/01/26/7-methods-to-retrieve-the-version-of-sap-executables-2/
- RFC_READ_TABLE security — https://securityboulevard.com/2022/06/sap-rfc-read-table-accessing-arbitrary-tables-in-sap/
