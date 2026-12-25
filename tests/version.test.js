import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../docs/${file}`, import.meta.url), 'utf8');

test('公開するファイルの版がそろっている', () => {
  const version = read('sw.js').match(/VERSION = '([^']+)'/)[1];
  for (const file of ['index.html', 'style.css', 'app.js', 'logic.js', 'data.js', 'import.js']) {
    const found = read(file).match(/版：(段階[\d-]+)/)?.[1];
    assert.equal(found, version, file);
  }
});
