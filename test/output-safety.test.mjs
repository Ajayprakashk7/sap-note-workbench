import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,symlinkSync,linkSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";

const cli = resolve("dist/cli.js");
const sample = resolve("examples/sample");
function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),"snw-output-safety-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const out=join(root,"reports"), other=join(root,"unrelated.txt");
  mkdirSync(out); writeFileSync(other,"SYNTHETIC KEEP");
  const run=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:root,encoding:"utf8",timeout:10000});
  return {root,out,other,run};
}
const expectRefusal=r=>{assert.equal(r.status,2);assert.match(r.stderr,/unsafe|already exists|name must/i)};

test("init --force refuses symlinks without replacing target or writing partial templates",t=>{
  const {out,other,run}=fixture(t);
  try{symlinkSync(other,join(out,"systems.csv"),"file")}catch(e){if(e.code==="EPERM")return t.skip("symlink unavailable");throw e}
  expectRefusal(run("init",out,"--force"));
  assert.equal(readFileSync(other,"utf8"),"SYNTHETIC KEEP");
  assert.deepEqual(readdirSync(out),["systems.csv"]);
});
test("init preflights dangling symlinks before any template is written",t=>{
  const {root,out,run}=fixture(t);
  try{symlinkSync(join(root,"absent"),join(out,"systems.csv"),"file")}catch(e){if(e.code==="EPERM")return t.skip("symlink unavailable");throw e}
  expectRefusal(run("init",out)); assert.deepEqual(readdirSync(out),["systems.csv"]);
});
test("init --force refuses multiply-linked files and directory collisions",t=>{
  const {out,other,run}=fixture(t);linkSync(other,join(out,"systems.csv"));
  expectRefusal(run("init",out,"--force"));assert.equal(readFileSync(other,"utf8"),"SYNTHETIC KEEP");
  assert.deepEqual(readdirSync(out),["systems.csv"]);
  rmSync(join(out,"systems.csv")); mkdirSync(join(out,"implemented.csv"));
  expectRefusal(run("init",out,"--force"));assert.deepEqual(readdirSync(out),["implemented.csv"]);
});
test("plan preflights DOT destination aliases before writing any other report",t=>{
  const {out,other,run}=fixture(t);
  try{symlinkSync(other,join(out,"review-graph.dot"),"file")}catch(e){if(e.code==="EPERM")return t.skip("symlink unavailable");throw e}
  expectRefusal(run("plan",sample,"--out",out,"--name","review","--fail-on","never"));
  assert.equal(readFileSync(other,"utf8"),"SYNTHETIC KEEP");
  assert.deepEqual(readdirSync(out),["review-graph.dot"]);
  rmSync(join(out,"review-graph.dot"));linkSync(other,join(out,"review-graph.dot"));
  expectRefusal(run("plan",sample,"--out",out,"--name","review","--fail-on","never"));
  assert.equal(readFileSync(other,"utf8"),"SYNTHETIC KEEP");assert.deepEqual(readdirSync(out),["review-graph.dot"]);
});
test("plan refuses path-like names and ordinary report replacement still works",t=>{
  const {root,out,run}=fixture(t);
  expectRefusal(run("plan",sample,"--out",out,"--name","../escaped","--fail-on","never"));
  assert.deepEqual(readdirSync(out),[]);assert.deepEqual(readdirSync(root).sort(),["reports","unrelated.txt"]);
  const args=["plan",sample,"--out",out,"--name","review","--fail-on","never","--anonymise"];
  const first=run(...args);assert.equal(first.status,0);assert.match(first.stderr,/DOT/);
  assert.equal(readdirSync(out).length,5);writeFileSync(join(out,"review-graph.dot"),"stale");
  const second=run(...args);assert.equal(second.status,0);
  assert.match(readFileSync(join(out,"review-graph.dot"),"utf8"),/^digraph prerequisites/);
  assert.equal(readdirSync(out).length,5);
});

const exportsDir=resolve("examples/imports");
const writerArgs={
  init:out=>["init",out,"--force"],
  plan:out=>["plan",sample,"--out",out,"--name","report","--fail-on","never"],
  import:out=>["import",exportsDir,"--out",out]
};
for(const [command,args] of Object.entries(writerArgs)){
  test(command+" rejects nominated and intermediate directory symlinks before writing",t=>{
    const {root,out,run}=fixture(t),alias=join(root,"alias");
    try{symlinkSync(out,alias,"dir")}catch(e){if(e.code==="EPERM")return t.skip("symlink unavailable");throw e}
    expectRefusal(run(...args(alias)));assert.deepEqual(readdirSync(out),[]);
    expectRefusal(run(...args(join(alias,"nested"))));assert.deepEqual(readdirSync(out),[]);
    // Preserve the raw path components: a symlink followed by '..' must not be normalized away.
    expectRefusal(run(...args(alias+"/../redirected")));assert.deepEqual(readdirSync(root).sort(),["alias","reports","unrelated.txt"]);
  });
}
test("direct import writer refuses member symlinks, hard links and special destinations",async t=>{
  const {out,other}=fixture(t);
  const {importExports,writeImported}=await import("../dist/importer.js");const r=importExports(exportsDir);
  const member=join(out,"import-report.json");
  try{symlinkSync(other,member,"file")}catch(e){if(e.code==="EPERM")return t.skip("symlink unavailable");throw e}
  assert.throws(()=>writeImported(r,out),/unsafe/i);assert.equal(readFileSync(other,"utf8"),"SYNTHETIC KEEP");assert.deepEqual(readdirSync(out),["import-report.json"]);
  rmSync(member);linkSync(other,member);
  assert.throws(()=>writeImported(r,out),/unsafe/i);assert.equal(readFileSync(other,"utf8"),"SYNTHETIC KEEP");assert.deepEqual(readdirSync(out),["import-report.json"]);
  rmSync(member);mkdirSync(member);
  assert.throws(()=>writeImported(r,out),/unsafe/i);assert.deepEqual(readdirSync(out),["import-report.json"]);
});
test("regular import can replace a complete pack, including nested ordinary output path",async t=>{
  const {root,run}=fixture(t),out=join(root,"new","input");
  const {importExports,writeImported}=await import("../dist/importer.js");const r=importExports(exportsDir);
  assert.equal(writeImported(r,out).length,5);writeFileSync(join(out,"notes.json"),"stale");
  assert.equal(writeImported(r,out).length,5); assert.ok(Array.isArray(JSON.parse(readFileSync(join(out,"notes.json"),"utf8"))));
  assert.equal(readdirSync(out).length,5);
  // Parent path traversal through real directories is supported, unlike traversal through symlinks.
  const init=run("init","new/../fresh");assert.equal(init.status,0);
  assert.deepEqual(readdirSync(join(root,"fresh")).sort(),["implemented.csv","notes.csv","systems.csv"]);
});

test("all writers reject FIFO output members without opening them",t=>{
  if(process.platform==="win32")return t.skip("POSIX FIFO only");
  const {root,out,run}=fixture(t);
  for(const [command,name] of [["init","systems.csv"],["plan","report-graph.dot"],["import","import-report.json"]]){
    const file=join(out,name),fifo=spawnSync("mkfifo",[file],{encoding:"utf8",timeout:1000});
    if(fifo.error?.code==="ENOENT")return t.skip("mkfifo unavailable");
    assert.equal(fifo.status,0,fifo.stderr);
    expectRefusal(run(...writerArgs[command](out)));assert.deepEqual(readdirSync(out),[name]);rmSync(file);
  }
});
