import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../docs/timer.js';

const TODAY = '2026-12-25';
const NEXT = '2026-12-26';
const MIN = 60000;
const run = (t, ms = 0) => T.settle(T.start(t, ms), ms + t.left * 1000, TODAY, TODAY);

test('25分から始まり、止めた時間は進まない', () => {
  let t = T.newTimer(TODAY);
  assert.equal(T.clock(T.secondsLeft(t, 0)), '25:00');
  t = T.start(t, 0);
  assert.equal(T.clock(T.secondsLeft(t, 61000)), '23:59');
  t = T.pause(t, 61000);
  assert.equal(T.secondsLeft(t, 99 * MIN), 1439);
  assert.equal(T.secondsLeft(T.start(t, 99 * MIN), 99 * MIN + 1000), 1438);
});

test('集中と休憩が入れ替わり、4回ごとに15分休む', () => {
  let t = T.newTimer(TODAY);
  const seen = [];
  for (let i = 0; i < 9; i++) {
    const r = run(t);
    t = r.timer;
    seen.push(`${r.ended}→${t.phase}${t.total / 60}/${T.dots(t)}`);
  }
  assert.deepEqual(seen, [
    'focus→break5/1', 'break→focus25/1', 'focus→break5/2', 'break→focus25/2', 'focus→break5/3',
    'break→focus25/3', 'focus→break15/4', 'break→focus25/0', 'focus→break5/1']);
  assert.equal(t.count, 5);
  assert.equal(T.isRunning(t), false);
});

test('時間が来るまでは変わらない。閉じている間に終わっていれば次へ進む', () => {
  const t = T.start(T.newTimer(TODAY), 0);
  assert.equal(T.settle(t, 25 * MIN - 1, TODAY, TODAY).ended, null);
  const r = T.settle(t, 500 * MIN, TODAY, TODAY);
  assert.deepEqual([r.ended, r.timer.phase, r.timer.count], ['focus', 'break', 1]);
});

test('日付が変わったら回数は0に戻る。昨日終わった集中は今日に数えない', () => {
  const t = T.start({ ...T.newTimer(TODAY), count: 3 }, 0);
  const moved = T.settle(t, MIN, NEXT, NEXT);
  assert.deepEqual([moved.ended, moved.timer.count, T.isRunning(moved.timer)], [null, 0, true]);
  assert.equal(T.settle(t, 25 * MIN, NEXT, NEXT).timer.count, 1);
  assert.equal(T.settle(t, 600 * MIN, NEXT, TODAY).timer.count, 0);
});

test('時計が戻っても、残りは元の長さを超えない', () => {
  assert.equal(T.secondsLeft(T.start(T.newTimer(TODAY), 60 * MIN), 0), 1500);
});

test('保存した内容を読み戻す。読めない内容は最初の状態にする', () => {
  const t = T.start({ ...T.newTimer(TODAY), count: 2 }, 1e12);
  assert.deepEqual(T.readTimer(JSON.stringify(t), TODAY), t);
  assert.equal(T.readTimer(JSON.stringify(t), NEXT).count, 0);
  for (const text of [null, '', '{', 'null', '[]', '{"phase":"x"}', JSON.stringify({ ...t, left: 99999 }), JSON.stringify({ ...t, endAt: 'a' })]) {
    assert.deepEqual(T.readTimer(text, TODAY), T.newTimer(TODAY), String(text));
  }
});
