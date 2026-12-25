'use strict';

const KEY = 'today-dashboard:stage0';
const $ = (id) => document.getElementById(id);
const show = (id, text) => { $(id).textContent = text; };
const clock = (date) =>
  `${date.getMonth() + 1}月${date.getDate()}日 ` +
  [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((n) => String(n).padStart(2, '0')).join(':');

show('started', clock(new Date()));

// 1・2 開き方
const standalone = navigator.standalone === true ||
  matchMedia('(display-mode: standalone)').matches;
show('mode', standalone
  ? '○ ホーム画面のアプリとして開いています'
  : 'まだSafariの中で開いています');
show('modeHelp', standalone
  ? '上にSafariのアドレス欄が見えなければ成功です。'
  : '先にホーム画面へ追加し、そこから開いて3〜5を試してください。Safariとホーム画面のアプリでは、文字の保存場所が別です。');

// 3 文字の保存
function restore() {
  let raw;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    show('saved', '× この画面では保存領域を使えません');
    return;
  }
  if (raw === null) {
    show('saved', 'まだ保存した文字はありません');
    return;
  }
  try {
    const data = JSON.parse(raw);
    if (typeof data.text !== 'string') throw new Error('unexpected data');
    $('memo').value = data.text;
    show('saved', `○ 前に保存した文字を読み出しました(${data.at}に保存)`);
  } catch {
    show('saved', '× 保存した内容が壊れていて読めません');
  }
}

$('memo').addEventListener('input', () => {
  const at = clock(new Date());
  const raw = JSON.stringify({ text: $('memo').value, at });
  try {
    localStorage.setItem(KEY, raw);
    if (localStorage.getItem(KEY) !== raw) throw new Error('not stored');
    show('saved', `保存しました(${at})。完全に閉じて、開き直してください`);
  } catch {
    show('saved', '× 保存できませんでした。閉じると文字が消えます');
  }
});

async function requestPersistence() {
  let kept = false;
  try {
    kept = await navigator.storage.persist();
  } catch { /* 使えない環境では「認められていない」と同じ扱いにする */ }
  show('persist', kept
    ? '保存領域の保護：認められました'
    : '保存領域の保護：認められていません(この表示でも、保存の試験は続けられます)');
}

// 4 機内モードでの起動
async function prepareOffline() {
  if (!('serviceWorker' in navigator)) {
    show('offline', '× この画面では機内モードの準備ができません');
    return;
  }
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    const worker = reg.installing;
    if (worker && !reg.active) {
      worker.addEventListener('statechange', () => {
        if (worker.state === 'redundant') {
          show('offline', '× 準備に失敗しました。通信を確かめて、開き直してください');
        }
      });
    }
  } catch {
    // 機内モードでは登録の確認に失敗することがある。準備済みなら下で分かる
    if (!(await navigator.serviceWorker.getRegistration())) {
      show('offline', '× 準備に失敗しました。通信を確かめて、開き直してください');
      return;
    }
  }
  await navigator.serviceWorker.ready;
  show('offline', '○ 準備ができました。機内モードで開き直してください');
}

function showNetwork() {
  show('net', navigator.onLine ? 'いまの通信：あり' : 'いまの通信：なし(この状態で起動できていれば成功です)');
}
addEventListener('online', showNetwork);
addEventListener('offline', showNetwork);

// 5 コピーした文字の取り込み。読んだ文字は保存せず、文字としてだけ表示する
function showRead(text, how) {
  const lines = text.split(/\r\n|\r|\n/).length;
  const tabs = text.split('\t').length - 1;
  show('read', `○ ${how}で読めました(${[...text].length}文字、${lines}行、タブ${tabs}個)`);
  $('content').textContent = text;
  $('content').hidden = false;
}

function openPaste(message) {
  show('read', message);
  $('content').hidden = true;
  $('pasteBox').hidden = false;
}

$('import').addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (text) {
      $('pasteBox').hidden = true;
      showRead(text, '「取り込む」');
    } else {
      openPaste('コピーした文字が見つかりません。文字をコピーしてから、もう一度押してください');
    }
  } catch (error) {
    openPaste(`「取り込む」では読めませんでした(${error.name})。下の貼り付け欄を使ってください`);
  }
});
$('showPaste').addEventListener('click', () => {
  openPaste('');
  $('paste').focus();
});
$('readPaste').addEventListener('click', () => {
  const text = $('paste').value;
  if (text) showRead(text, '貼り付け欄');
  else openPaste('貼り付け欄が空です');
});

restore();
requestPersistence();
showNetwork();
prepareOffline();
