import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {VERSION} from '../dist/index.js';
test('compiled version and CLI help match package and released version',()=>{
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
 assert.equal(VERSION,pkg.version);
 const cli=fileURLToPath(new URL('../dist/cli.js',import.meta.url));
 assert.equal(execFileSync(process.execPath,[cli,'--help'],{encoding:'utf8'}).split('\n')[0],`sap-note-workbench ${pkg.version}`);
});
