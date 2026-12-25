import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../docs/${file}`, import.meta.url), 'utf8');

test('公開するファイルの版がそろっている', () => {
  const version = read('sw.js').match(/VERSION = '([^']+)'/)[1];
  for (const file of ['index.html', 'style.css', 'app.js', 'logic.js', 'data.js', 'import.js', 'timer.js', 'look.js']) {
    const found = read(file).match(/版：(段階[\d-]+)/)?.[1];
    assert.equal(found, version, file);
  }
});

test('公開するファイルは、すべて保存の対象に入っている', () => {
  const worker = read('sw.js');
  const files = readdirSync(new URL('../docs/', import.meta.url)).filter((f) => !['sw.js', 'index.html', '.nojekyll', 'OFL.txt'].includes(f));
  for (const file of files) assert.ok(worker.includes(`'${file}'`), file);
});
