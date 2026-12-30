# Input contract

Metadata only. Never include SAP Note body text (copyright) or credentials.

See README for fields. Lists in CSV are `;`-separated. JSON accepts camelCase or snake_case keys. Unknown kernel/component levels are findings (NW014/NW015), never assumed OK.

## Bulk fields (v1.1.0)
Notes: `status` (e.g. Obsolete), `supersededBy`, `includedIn` (`SAP_BASIS:758/9` = fix included in that SP),
`componentMax` (validity upper bound), `category`. Config: `usedComponents`, `usedObjects`,
`targetComponents` (planned SP levels), `waveSize`, `effort` {reviewMinutesPerNote, batchMinutesPerNote,
waveOverheadMinutes, manualMinutesPerActivity}. Bulk CSV/JSON import of hundreds of rows is supported;
duplicate note+version rows are deduplicated and reported.
