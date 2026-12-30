// Deterministic fictional 120-note bulk sample. No real SAP Notes.
import { writeFileSync } from "node:fs";
const notes = [];
for (let i = 0; i < 120; i++) {
  const id = String(3100000 + i);
  const n = { note: id, version: "1", title: `Fictional bulk note ${i + 1}`,
    component: i % 3 === 0 ? "S4CORE" : "SAP_BASIS",
    priority: i % 17 === 0 ? "hotnews" : i % 5 === 0 ? "high" : "medium",
    correctionInstructions: 1 + (i % 4), objects: [`PROG:ZBULK_${i % 40}`], reversible: i % 23 !== 0, snoteApplicability: "applicable", manualActivityStatus: "none" };
  if (i > 0 && i % 9 === 0) n.prerequisites = [String(3100000 + i - 1)];
  if (i % 5 === 0) n.manualPre = ["Create customizing entry in ZCUST"];
  if (i % 4 === 0) n.manualPost = ["Run report ZSETUP"];
  if (i % 13 === 0) n.manualPost = [...(n.manualPost ?? []), "Verify customizing table content", "Check result with functional team"];
  if (i % 11 === 0) n.status = "Obsolete";
  if (i % 19 === 0 && i > 0) n.supersededBy = String(3100000 + i - 1);
  if (i % 15 === 0) n.includedIn = "SAP_BASIS:758/9";
  if (i % 10 === 0) { n.tci = true; n.tciReady = i % 20 === 0; }
  if (i % 29 === 0) n.kernelMin = "7.99";
  if (i % 31 === 0) n.downtime = true;
  notes.push(n);
}
for (const n of notes) if (n.manualPre || n.manualPost) n.manualActivityStatus = "required";
notes.push({ ...notes[1] }); // duplicate row, deduplicated
const systems = ["DEV", "QAS", "PRD"].map(role => ({ sid: role, role, kernel: "7.93",
  components: { SAP_BASIS: "758/2", S4CORE: "107/2" } }));
writeFileSync(new URL("notes.json", import.meta.url), JSON.stringify(notes, null, 2) + "\n");
writeFileSync(new URL("systems.json", import.meta.url), JSON.stringify(systems, null, 2) + "\n");
writeFileSync(new URL("config.json", import.meta.url), JSON.stringify({
  targetComponents: { SAP_BASIS: "758/9" }, waveSize: 25,
  owners: { basis: "basis-team", customizing: "functional-team" } }, null, 2) + "\n");
writeFileSync(new URL("implemented.csv", import.meta.url),
  "note,sid,version\n" + ["DEV", "QAS", "PRD"].map(s => `3100002,${s},1`).join("\n") + "\n");
console.log("generated", notes.length, "rows");
