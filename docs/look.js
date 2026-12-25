// 版：段階5-2
// 見た目と動きの部品。データには触れない。
// 飾りの文字はCSSのcontentで出し、読み上げ用の文字(.sr)を別に1つだけ置く。

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const isCalm = () => calm.matches;
const SOFT = 'cubic-bezier(.22,.9,.25,1)';

const span = (className) => Object.assign(document.createElement('span'), { className });

// ---- 数字の回転 ----

const rolled = new WeakMap();
/** 数字だけを縦に回して切り替える。桁や単位が変わったときは0から回す */
export function roll(el, text) {
  let state = rolled.get(el);
  if (!state) {
    const face = span('roll');
    face.setAttribute('aria-hidden', 'true');
    state = { text: null, shape: null, label: span('sr'), face, digits: [] };
    el.replaceChildren(state.label, face);
    rolled.set(el, state);
  }
  if (state.text === text) return;
  state.text = text;
  state.label.textContent = text;
  const shape = text.replace(/\d/g, '0');
  if (state.shape !== shape) {
    state.shape = shape;
    const cells = [...text].map((c) => {
      const cell = document.createElement('i');
      cell.className = /\d/.test(c) ? 'digit' : c === ':' ? 'mark' : 'unit';
      if (cell.className !== 'digit') cell.dataset.c = c;
      return cell;
    });
    state.digits = cells.filter((c) => c.className === 'digit');
    state.face.replaceChildren(...cells);
    void state.face.offsetWidth; // 0の位置を一度描かせてから回す
  }
  const digits = text.match(/\d/g) ?? [];
  state.digits.forEach((cell, i) => cell.style.setProperty('--v', digits[i]));
}

/** 秒ごとの表示。変わった桁だけを、上から下へ入れ替える */
export function tickDigits(el, text) {
  if (el.children.length !== text.length) {
    el.replaceChildren(...[...text].map(() => document.createElement('span')));
  }
  [...text].forEach((c, i) => {
    const place = el.children[i];
    const old = place.firstChild;
    if (old?.textContent === c) return;
    const next = document.createElement('b');
    next.textContent = c;
    if (!old || isCalm()) {
      place.replaceChildren(next);
      return;
    }
    place.replaceChildren(next, old);
    const timing = { duration: 520, easing: SOFT };
    next.animate([{ transform: 'translateY(-70%)', opacity: 0 }, { transform: 'none', opacity: 1 }], timing);
    old.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(70%)', opacity: 0 }], { ...timing, fill: 'forwards' })
      .onfinish = () => old.remove();
  });
}

const CIRCLE = 2 * Math.PI * 82;
/** 輪の長さ。0から1 */
export const arc = (circle, part) => {
  circle.style.strokeDasharray = `${CIRCLE * part} ${CIRCLE}`;
  circle.style.opacity = part ? 1 : 0; // 長さ0でも丸い端が点になって残るため
};

// ---- 中身の差し替え ----

const keyOf = (node) => node.dataset?.key;

function sync(old, next) {
  if (old.nodeType !== Node.ELEMENT_NODE) {
    if (old.data !== next.data) old.data = next.data;
    return;
  }
  for (const { name } of [...old.attributes]) {
    if (name !== 'style' && !next.hasAttribute(name)) old.removeAttribute(name);
  }
  for (const { name, value } of next.attributes) {
    if (name !== 'style' && old.getAttribute(name) !== value) old.setAttribute(name, value);
  }
  if (old.style.cssText !== next.style.cssText) old.style.cssText = next.style.cssText;
  morph(old, [...next.childNodes]);
}

/**
 * 同じものは作り直さず、変わった所だけを書き換える。
 * 動きが途中で切れず、読み上げの位置やフォーカスも残る。新しく入れたkeyつきの要素を返す。
 */
export function morph(parent, nodes) {
  const keyed = new Map([...parent.childNodes].filter(keyOf).map((c) => [keyOf(c), c]));
  const added = [];
  let at = parent.firstChild;
  for (const next of nodes) {
    const key = keyOf(next);
    const old = key ? keyed.get(key) : at && !keyOf(at) ? at : null;
    if (old && old.nodeName === next.nodeName) {
      if (old === at) at = at.nextSibling;
      else parent.insertBefore(old, at);
      sync(old, next);
    } else {
      parent.insertBefore(next, at);
      if (key) added.push(next);
    }
  }
  while (at) {
    const after = at.nextSibling;
    at.remove();
    at = after;
  }
  return added;
}

/** 行の追加と並べ替えを、すべらせて見せる */
export function morphRows(parent, nodes, first) {
  const rows = () => [...parent.querySelectorAll('[data-key]')];
  const before = new Map(rows().map((r) => [keyOf(r), r.getBoundingClientRect().top]));
  morph(parent, nodes);
  if (first || isCalm()) return;
  for (const row of rows()) {
    const from = before.get(keyOf(row));
    if (from === undefined) {
      row.animate([{ height: '0px', opacity: 0 }, { height: `${row.offsetHeight}px`, opacity: 1 }], { duration: 900, easing: SOFT });
      continue;
    }
    const moved = from - row.getBoundingClientRect().top;
    if (Math.abs(moved) > 1) row.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 900, easing: SOFT });
  }
}

export function enter(nodes) {
  if (isCalm()) return;
  nodes.forEach((node, i) => node.animate(
    [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }],
    { duration: 1000, delay: i * 110, easing: SOFT, fill: 'backwards' },
  ));
}

// ---- ガラスのふち ----

const SCENE = { width: 1640, height: 1240 }; // scene.jpgの大きさ。縦は継ぎ目なく並ぶ
const LENS = 1.22;

function place(el, root) {
  let x = 0;
  let y = 0;
  for (let e = el; e && e !== root; e = e.offsetParent) {
    x += e.offsetLeft;
    y += e.offsetTop;
  }
  return [x, y];
}

/** ふちに、背景を少し拡大してずらした絵を重ねる。屈折して見える */
export function setGlass(root, scene) {
  const cards = [...root.querySelectorAll('.glass')];
  for (const card of cards) {
    const rim = span('rim');
    rim.setAttribute('aria-hidden', 'true');
    card.prepend(rim);
  }
  const fit = () => {
    const width = root.offsetWidth;
    const scale = Math.max(width / SCENE.width, 0.6);
    const left = (width - SCENE.width * scale) / 2;
    const size = (n) => `${SCENE.width * scale * n}px ${SCENE.height * scale * n}px`;
    scene.style.backgroundSize = `auto, ${size(1)}`;
    scene.style.backgroundPosition = `0 0, ${left}px 0`;
    for (const card of cards) {
      const [x, y] = place(card, root);
      const { offsetWidth: w, offsetHeight: h } = card;
      const rim = card.firstElementChild;
      rim.style.backgroundSize = size(LENS);
      rim.style.backgroundPosition = `${w / 2 - (x + w / 2 - left) * LENS}px ${h / 2 - (y + h / 2) * LENS}px`;
    }
  };
  const observer = new ResizeObserver(fit);
  observer.observe(root);
  for (const card of cards) observer.observe(card);
  fit();
}
