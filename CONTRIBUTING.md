# Contributing to SAP Note Workbench

This is an experimental, offline planning aid. It cannot fetch notes,
verify a live landscape, approve a change or implement corrections.
Read the [evidence gate](docs/review-gate.md) before changing planner
behaviour.

## Run the fictional demo

From your fork or a fresh clone, with Node 20 or later and npm:

```bash
git clone https://github.com/Ajayprakashk7/sap-note-workbench.git
cd sap-note-workbench
npm ci --ignore-scripts
npm test
```

The build runs as part of the test command. For a POSIX shell, try a separate,
temporary evidence output (keeps checked-in example reports unchanged):

```bash
out="$(mktemp -d)"
node dist/cli.js plan examples/sample --as-of 2026-12-30 --out "$out" --name sample-report
```

The demo intentionally returns **NO-GO (exit 1)**: 4 fictional notes,
0 automated waves, and 9 scoped manual review activities. The five report
files (Markdown, HTML, JSON, DOT and manual checklist CSV) are in your
temporary directory. This is expected, not a setup error. Exit 2 means
incomplete evidence or a usage/input error; never interpret a blocked
plan as permission to implement.

## Choose a reviewable change

- Browse [open good-first issues](https://github.com/Ajayprakashk7/sap-note-workbench/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22).
  Check assignees, comments and linked PRs. Ask before duplicating an active
  change.
- Small contributions are useful: an import edge case with a minimal
  fictional CSV/TSV fixture, a documentation clarification, a test showing
  why unknown metadata must remain blocked, or a misleading report label.
- For parser cases, start with `examples/imports/` and `test/import.test.mjs`;
  for planning and evidence gates, see `test/fail-closed-review.test.mjs`,
  `test/workbench.test.mjs` and `docs/input-contract.md`.
- For a new adapter, risk rule or effort-model proposal, agree scope in
  its issue before implementing it. Do not turn missing evidence into
  automatic eligibility, release instructions, or a claimed time saving.

## Fixture and privacy checklist

Only create new fictional metadata. Use invented note numbers, SIDs, object
names, component/transport identifiers and task text; never copy customer
exports, genuine SAP Note content/corrections, screenshots, credentials,
employer/client names, or actual job logs. Do not paste real evidence packs
even when marked anonymised. The reported anonymisation feature does not
constitute a complete privacy scrubber. For security concerns, follow
[SECURITY.md](SECURITY.md) without including sensitive data.

In the PR, include a minimal reproduction, expected versus actual result,
the regression test and the exact command you ran. Assert the negative case
too (unknown/conflicted information remains blocked). Keep runtime
dependencies at zero and runtime/tests offline and deterministic after
initial dependency setup.

Fork the repository for changes, create a focused branch and link the
relevant issue in the PR.
