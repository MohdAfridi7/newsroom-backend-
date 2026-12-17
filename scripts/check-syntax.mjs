import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const roots = ['src', 'tests'];
const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (/\.(?:js|mjs)$/.test(entry.name)) files.push(path);
  }
}
for (const dir of roots) walk(resolve(dir));
let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed++;
    process.stderr.write(`FAIL ${file}\n${result.stderr}`);
  }
}
console.log(`Syntax check: ${files.length - failed}/${files.length} files passed.`);
process.exitCode = failed ? 1 : 0;
