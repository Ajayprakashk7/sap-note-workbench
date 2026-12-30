# Enterprise runbook

1. Export note metadata + landscape inventory. 2. Run plan, resolve NO-GO findings. 3. CAB review of evidence pack. 4. Implement in DEV via SNOTE only (automatic candidates via native SNOTE Batch Processing, exceptions individually), manual steps with owners/evidence. 5. Transport QAS, retest, sign-off. 6. PRD import in window if downtime/restart flagged. 7. Archive evidence pack with hashes.

## Hundreds of notes: the funnel
Export the full candidate list (System Recommendations / Maintenance Planner / Patch Day) as metadata.
Run the plan once: pruned notes need no review; check the compatibility matrix before touching DEV;
feed waves to native SNOTE Batch Processing in DEV (this tool prepares waves, SNOTE implements; it is not a replacement engine); give each owner their slice of the manual-activities register
(CSV checklist); humans review only the exceptions list. Attach the evidence pack to the ChaRM change.
See docs/research.md for sources and the effort-estimate model.
