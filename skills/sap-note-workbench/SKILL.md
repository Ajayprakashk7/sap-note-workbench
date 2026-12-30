---
name: sap-note-workbench
description: Plan SAP Note implementation offline from metadata — prerequisites, conflicts, sequence, transports, checklist, test/rollback, go/no-go.
---

Run `sap-note-workbench import <exports> --out <dir>` then `sap-note-workbench plan <dir>`; never handle S-user credentials; never paste SAP Note text; resolve NO-GO before SNOTE; implement only in DEV (automatic candidates via native SNOTE Batch Processing — the tool prepares waves, it is not a replacement engine), exceptions individually, transport onward. Manual/unknown activity, missing applicability, locked objects and unready TCI are never automatic candidates.
