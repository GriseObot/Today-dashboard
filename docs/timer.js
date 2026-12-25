// 版：段階5-3
// ポモドーロの計算だけを行う。画面にも保存領域にも触れない。
// 終わる時刻(endAt、ミリ秒)から残りを出すので、画面を閉じていた間も正しく進む。
import { isDate } from './data.js';

export const MINUTES = { focus: 25, short: 5, long: 15 };
export const ROUND = 4; // この回数の集中ごとに長い休憩

const breakMinutes = (count) => (count > 0 && count % ROUND === 0 ? MINUTES.long : MINUTES.short);
const lengthOf = (phase, count) => (phase === 'focus' ? MINUTES.focus : breakMinutes(count)) * 60;

/** 止まった状態で、集中か休憩を最初から用意する */
export const choose = (t, phase) => {
  const total = lengthOf(phase, t.count);
  return { ...t, phase, total, left: total, endAt: null };
};
export const newTimer = (today) => choose({ date: today, count: 0 }, 'focus');

export const isRunning = (t) => t.endAt !== null;
export const secondsLeft = (t, ms) =>
  (isRunning(t) ? Math.min(t.total, Math.max(0, Math.ceil((t.endAt - ms) / 1000))) : t.left);

export const start = (t, ms) => ({ ...t, endAt: ms + t.left * 1000 });
export const pause = (t, ms) => ({ ...t, left: secondsLeft(t, ms), endAt: null });

/** 日付が変わったら回数を0に戻す。動いているタイマーは止めない */
export const onDate = (t, today) => (t.date === today ? t : { ...t, date: today, count: 0 });

/** 時間が来ていたら次へ進める。集中は、終わった日が今日のときだけ数える */
export function settle(t, ms, today, endDate) {
  const current = onDate(t, today);
  if (!isRunning(current) || secondsLeft(current, ms) > 0) return { timer: current, ended: null };
  const focus = current.phase === 'focus';
  const count = current.count + (focus && endDate === today ? 1 : 0);
  return { timer: choose({ ...current, count }, focus ? 'break' : 'focus'), ended: current.phase };
}

/** 右上の点の数。4回目の後の休憩では4つともつける */
export const dots = (t) => t.count % ROUND || (t.count && t.phase === 'break' ? ROUND : 0);

export const clock = (seconds) =>
  [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');

/** 保存してあった内容を検査する。読めなければ最初の状態にする */
export function readTimer(text, today) {
  let raw = null;
  try {
    raw = JSON.parse(text);
  } catch { /* 下で最初の状態にする */ }
  const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const ok = raw && ['focus', 'break'].includes(raw.phase) && isDate(raw.date) && whole(raw.count, 0, 999)
    && whole(raw.total, 1, 3600) && whole(raw.left, 0, raw.total)
    && (raw.endAt === null || whole(raw.endAt, 0, Number.MAX_SAFE_INTEGER));
  if (!ok) return newTimer(today);
  const { phase, date, count, total, left, endAt } = raw;
  return onDate({ phase, date, count, total, left, endAt }, today);
}
