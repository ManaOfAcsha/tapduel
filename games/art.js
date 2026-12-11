// 공용 그림 도구. 화풍: "장난감 게임기 도트"(docs/UI_STYLE.md) — 캐릭터와 같은 진갈색 외곽선 + 파스텔 + 굵은 픽셀.
// 모든 미니게임은 이 도구로 그려서 화면 톤을 맞춘다. DOM 의존 없음(노드 검사기에서도 import·draw 가능).
//   · 글씨: label()/text() → Galmuri 도트 글씨(pixel.js ptext). 다른 글꼴 금지.
//   · 도트 UI 부품(게이지·말풍선·팻말·꼬리표·리본·숫자판·아이콘 줄·도트 원): 아래 "도트 UI 부품" — docs/MINIGAME_GUIDE.md
//   · 벡터로 그린 소품(낚싯대·줄·찌·광선)을 도트로: pixelLayer(g, fn) — 반 해상도에 그려 이웃 픽셀로 키운다.
import { W, H } from './util.js';
import { UI, ptext, textW, textBox, pxSize, nine, nineFace, spr, sprSize, pgauge, footprint, footPop } from '../pixel.js';

export const INK = UI.ink; // 캐릭터 외곽선과 같은 진갈색(예전 남색 #2b2340 → 도트 콘셉트로 통일)
const HAS_DOM = typeof document !== 'undefined'; // 스프라이트 시트(아이콘·9-slice)는 브라우저에서만
export const PAL = {
  sky: '#8fd3ff', skyLight: '#e3f6ff', night: '#2d2a55',
  grass: '#6cc04a', grassDark: '#4fa236', sand: '#f3d9a4', dirt: '#c98d5a',
  wood: '#b9773f', woodDark: '#8a5428', stone: '#c9cdd6', stoneDark: '#9097a6',
  water: '#4fb3e8', waterDark: '#2d86c4',
  red: '#ff5a5f', orange: '#ff9f1c', yellow: '#ffd23f', green: '#3bb273', mint: '#8be0c3',
  blue: '#4d9de0', purple: '#7768ae', pink: '#ff8fab', brown: '#8d5a3b',
  white: '#fffdf7', cream: '#fff3d6', gray: '#c9cdd6', dark: '#3d3a4b',
  me: '#ff9f1c', opp: '#4d9de0', // 나 = 주황 콩, 상대 = 파랑 콩
};

function finish(g, fill, lw) {
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (lw) {
    g.lineWidth = lw;
    g.strokeStyle = INK;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.stroke();
  }
}

export function circle(g, x, y, r, fill, lw = 4) {
  g.beginPath();
  g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  finish(g, fill, lw);
}

export function ellipse(g, x, y, rx, ry, fill, lw = 4, rot = 0) {
  g.beginPath();
  g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, Math.PI * 2);
  finish(g, fill, lw);
}

export function box(g, x, y, w, h, r, fill, lw = 4) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
  finish(g, fill, lw);
}

export function poly(g, pts, fill, lw = 4) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  finish(g, fill, lw);
}

export function line(g, x1, y1, x2, y2, lw = 4, color = INK) {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.lineWidth = lw;
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.stroke();
}

/**
 * 바닥 그림자. 가장자리가 부드러운 타원(겹친 두 장). 장면 조명(setScene)이 켜져 있으면
 * 그 톤의 색·진하기·길이를 따른다 — 노을엔 길고 붉게, 밤엔 푸르고 진하게.
 */
export function shadow(g, x, y, rx, alpha = 0.18) {
  const sh = lit() ? SCENE.tone?.shadow : null;
  const rgb = sh?.rgb ?? '20,10,40';
  const a = sh ? (alpha * sh.alpha) / 0.18 : alpha;
  const sx = sh?.stretch ?? 1;
  const ry = rx * 0.28;
  globalThis.__sceneRec?.('shadow', g, { x, y, rx: rx * sx });
  // 도트 타원 두 장(계단 모서리) — 부드러운 벡터 타원 대신
  pxOval(g, x, y, rx * sx * 1.12, ry * 1.25, `rgba(${rgb},${a * 0.5})`, { ink: null });
  pxOval(g, x, y, rx * sx * 0.82, ry * 0.85, `rgba(${rgb},${a * 0.5})`, { ink: null });
}

/** 위→아래 그라데이션 배경 */
export function sky(g, top = PAL.sky, bottom = PAL.skyLight) {
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
}

/** y부터 아래를 땅으로 칠한다 (윗단 띠 포함) */
export function ground(g, y, fill = PAL.grass, top = PAL.grassDark) {
  g.fillStyle = fill;
  g.fillRect(0, y, W, H - y);
  g.fillStyle = top;
  g.fillRect(0, y, W, 10);
  line(g, 0, y, W, y, 4);
}

/** 천천히 흐르는 구름 몇 개 */
export function clouds(g, t, y = 130, alpha = 0.9) {
  g.globalAlpha = alpha;
  for (let i = 0; i < 3; i++) {
    const x = ((i * 150 + t * 0.012 * (i + 1)) % (W + 120)) - 60;
    const yy = y + i * 38;
    circle(g, x, yy, 18, PAL.white, 0);
    circle(g, x + 20, yy - 8, 22, PAL.white, 0);
    circle(g, x + 42, yy, 16, PAL.white, 0);
  }
  g.globalAlpha = 1;
}

/** 5각 별 */
export function star(g, x, y, r, fill = PAL.yellow, lw = 3) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  poly(g, pts, fill, lw);
}

// 색을 밝게(+)·어둡게(-). '#rrggbb' 만 다루고 그 밖의 색은 그대로 둔다(fx.js 의 tone 과 같은 식).
const MIX = new Map();
function mixTone(color, k) {
  const key = color + k;
  let v = MIX.get(key);
  if (v) return v;
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) v = color;
  else {
    const n = parseInt(m[1], 16);
    const ch = (c) => Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k));
    v = `#${((1 << 24) | (ch(n >> 16) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).slice(1)}`;
  }
  MIX.set(key, v);
  return v;
}
// 몽글 팡 모양(칸 단위)을 한 번 계산해 둔다: 둥근 꽃잎 n장이 붙은 구름. 줄마다 [칸 x, 칸 y, 길이, 종류(0 외곽선·1 면·2 밝은 줄·3 그늘)].
const POP_MASK = new Map();
function popMask(rcx, rcy, n) {
  const key = (rcx * 512 + rcy) * 16 + n;
  let runs = POP_MASK.get(key);
  if (runs) return runs;
  const Rx = rcx - 1; // 면 반지름(바깥 한 칸은 외곽선)
  const Ry = rcy - 1;
  const R = Math.min(Rx, Ry);
  const depth = Math.max(0.16, Math.min(0.3, 2.2 / Math.max(1, R))); // 작은 팡도 꽃잎이 한 칸 넘게 들어가게
  const SW = 2 * rcx + 1;
  const SH = 2 * rcy + 1;
  const m = new Uint8Array(SW * SH);
  const eps = 0.4 / Math.max(1, Rx * Ry);
  for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) {
    const dx = (i - rcx) / Math.max(1, Rx); // 타원은 반지름 1 인 원으로 눌러서 같은 식으로
    const dy = (j - rcy) / Math.max(1, Ry);
    const lim = 1 - depth + depth * Math.abs(Math.cos((n / 2) * (Math.atan2(dy, dx) + Math.PI / 2)));
    if (dx * dx + dy * dy <= lim * lim + eps) m[j * SW + i] = 1;
  }
  const at = (i, j) => (i >= 0 && j >= 0 && i < SW && j < SH ? m[j * SW + i] : 0);
  runs = [];
  for (let j = 0; j < SH; j++) {
    let kind = -1;
    let i0 = 0;
    for (let i = 0; i <= SW; i++) {
      let k = -1;
      if (i < SW) {
        if (at(i, j)) {
          const lit = !at(i, j - 1) || !at(i - 1, j);
          const dim = !at(i, j + 1) || !at(i + 1, j) || (R + 1 >= 12 && (!at(i, j + 2) || !at(i + 2, j) || !at(i + 1, j + 1))); // 큰 팡은 그늘 두 칸
          k = lit && !dim && i - rcx + (j - rcy) < 0 ? 2 : dim && !lit && i - rcx + (j - rcy) > 0 ? 3 : 1;
        } else if (at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1)) k = 0;
      }
      if (k !== kind) {
        if (kind >= 0) runs.push([i0 - rcx, j - rcy, i - i0, kind]);
        kind = k;
        i0 = i;
      }
    }
  }
  if (POP_MASK.size > 160) POP_MASK.delete(POP_MASK.keys().next().value);
  POP_MASK.set(key, runs);
  return runs;
}
/**
 * 충격 효과 — 몽글 팡(둥근 꽃잎 구름). 예전엔 뾰족한 만화 폭발이었다 → 회장 피드백 "날카로운 말풍선이 몰입을 깬다, 우리 테마는 덜 날카롭다".
 * 2px 칸에 계단으로 찍는다(fillRect 만 — 도트 층 안팎 어디서 불러도 도트). r = 예전 가시 끝 자리(배치·글씨 크기 계산은 그대로),
 * 구름은 그 0.8배까지만 차고 글씨가 들어가는 안쪽은 예전 골짜기(0.55r)보다 넓다. fill 은 살짝 파스텔로 띄운다. spikes = 꽃잎 수의 어림(많을수록 잘게), lw 0 = 외곽선 없음.
 * ry = 세로 반지름(안 주면 r 과 같다 = 둥근 구름). 글씨가 든 팡은 burstLabel 이 글씨 상자에 맞춰 납작한 구름으로 부른다.
 */
export function burst(g, x, y, r, fill = PAL.yellow, spikes = 10, lw = 3, ry = null) {
  const u = 2;
  const rcx = Math.max(2, Math.round((r * 0.8) / u)); // 가시 끝(r)까지 꽉 채우면 구름이 장면을 너무 덮는다 → 0.8r (꽃잎 골 ≈ 0.62r, 글씨 칸 0.55r 보다 넓다)
  const rcy = ry == null ? rcx : Math.max(2, Math.round((ry * 0.8) / u));
  const rc = Math.round((rcx + rcy) / 2);
  const n = rc < 7 ? 5 : rc < 13 ? 6 : Math.max(6, Math.min(9, Math.round(spikes * 0.7)));
  const runs = popMask(rcx, rcy, n);
  const base = mixTone(fill, 0.2);
  const cols = [lw ? INK : null, base, mixTone(fill, 0.62), mixTone(base, -0.13)];
  const x0 = Math.round(x / u) * u;
  const y0 = Math.round(y / u) * u;
  let cur = -1;
  for (const [i, j, len, kind] of runs) {
    if (!cols[kind]) continue;
    if (kind !== cur) g.fillStyle = cols[(cur = kind)];
    g.fillRect(x0 + i * u, y0 + j * u, len * u, u);
  }
}

// ---------- 효과 글씨 맞춤(폭발·말풍선·팻말) ----------
// 회장 피드백 ① "펑 같은 건 글자가 거의 꽉차거나 삐져 나온듯한 느낌" ② (2026-12-03) "'지금!' 말풍선이 너무 인색하다 — 글씨를 욱여넣은 것 같다, 좀 더 키워라".
// 원인: 틀 크기와 글씨 크기를 따로 정했고(burst + label 따로 호출), 상한(maxR)에 걸리면 글씨가 안 들어가도 그대로 그렸다.
// 해결: 글씨 상자를 먼저 재고 구름을 거기에 맞춘다 — 글씨는 구름 안쪽 폭·높이의 60~65% 만 차지한다.
//   구름(외곽선 포함)은 0.8r 까지 차고 꽃잎 안쪽 면의 평균 반지름은 ≈ 0.70r 이다 → 글씨 반폭 ≤ 0.45·rx, 반높이 ≤ 0.45·ry (0.45 / 0.70 ≈ 64%).
//   글씨는 대개 가로로 길어서 구름도 가로로 긴 타원이 된다(둥근 구름에 맞추면 위아래만 휑하게 커져 얼굴을 가린다). 너무 납작하면 구름 같지 않아 세로 ≥ 가로의 62%.
//   모서리는 사방 4px 를 더 띄운 상자가 골짜기(0.55r) 안 — 꽃잎 골에도 안 닿는다(짧은 글씨 "짝!"·"쾅!" 은 이 조건이 크기를 정한다). 상한(maxR)보다 "글씨가 넉넉히 들어감"이 먼저다.
const BURST_TEXT = 0.45; // 글씨 반폭·반높이 / 구름 반지름(r)
const BURST_VALLEY = 0.55;
const BURST_PAD = 4; // 글씨 상자 모서리와 골짜기 사이에 더 두는 여백(px)
const BURST_FLAT = 0.62; // 구름 세로 / 가로 최소
const BURST_SLIM = 0.85; // 구름 가로 / 세로 최소(느낌표 하나처럼 세로로 긴 글씨)
const BURST_HEAD = 1; // 한글은 글자 칸 위아래를 꽉 채운다 → 세로로 1px 더 비운다
const lineGap = 4;
const isBold = (size) => pxSize(size) >= 18;
const burstBox = (text, size) => textBox(text, { size, bold: isBold(size), outline: true, gap: lineGap });
/** 이 글씨(외곽선 포함)가 넉넉히 들어가는 가장 작은 구름 { rx, ry } (burst 의 r·ry) */
export function burstFit(text, size) {
  const b = burstBox(text, size);
  const hw = (b.x1 - b.x0) / 2;
  const hh = (b.y1 - b.y0) / 2 + BURST_HEAD;
  let rx = hw / BURST_TEXT;
  let ry = Math.max(hh / BURST_TEXT, rx * BURST_FLAT);
  rx = Math.max(rx, ry * BURST_SLIM);
  const k = Math.hypot((hw + BURST_PAD) / rx, (hh + BURST_PAD) / ry) / BURST_VALLEY;
  if (k > 1) { rx *= k; ry *= k; }
  return { rx: Math.ceil(rx), ry: Math.ceil(ry) };
}
/** 구름 (rx, ry) 에 넉넉히 들어가는 가장 큰 글씨 크기(size 이하, minSize 이상, 6의 배수). 없으면 0 */
export function burstTextSize(text, rx, size, minSize = 18, ry = rx) {
  for (let s = pxSize(size); s >= Math.max(12, minSize); s -= 6) {
    const b = burstBox(text, s);
    const hw = (b.x1 - b.x0) / 2;
    const hh = (b.y1 - b.y0) / 2 + BURST_HEAD;
    if (hw <= BURST_TEXT * rx && hh <= BURST_TEXT * ry && Math.hypot((hw + BURST_PAD) / rx, (hh + BURST_PAD) / ry) <= BURST_VALLEY) return s;
  }
  return 0;
}
/** 여러 줄(\n) 외곽선 글씨를 (x, y) 가운데에 */
export function labelLines(g, text, x, y, size, fill = PAL.white) {
  const lines = String(text).split('\n');
  const lh = pxSize(size) + lineGap;
  lines.forEach((l, i) => drawLabel(g, l, x, y + (i - (lines.length - 1) / 2) * lh, size, fill));
}
/**
 * 폭발 + 효과 글씨("펑!", "쾅!", "골인!"): 글씨를 재서 구름 크기를 정한다 — 글씨가 구름 안쪽 폭·높이의 60~65%(위 설명).
 * 글씨가 든 구름은 burst() + label() 을 따로 부르지 말고 반드시 이걸로 그린다(따로 부르면 글씨가 꽉 찬다).
 *   size     원하는 글자 크기 · minSize 읽히는 최소 크기(기본 18) · color 글자색 · fill 폭발색 · spikes · lw
 *   r        지금 폭발 반지름(커지는 애니메이션, 둥근 구름). 주면 r 는 그대로 두고 글씨를 그 안에 맞게 줄이며,
 *            minSize 로도 안 들어가면(아직 작을 때) 글씨를 그리지 않는다 — 폭발이 충분히 커진 뒤에 글씨가 나온다. ry = 세로 반지름(기본 r).
 *   minR/maxR  r 를 안 줄 때 자동 크기(가로 반지름)의 하한·상한. 상한에 걸리면 글씨를 minSize 까지 줄이고,
 *            그래도 안 들어가면 상한을 넘겨서라도 글씨에 맞춘다(욱여넣지 않는다).
 *   layer    폭발을 도트 층(pixelLayer)에 그린다(기본 true) · cache 도트 층 캐시 키 · alpha
 *   pop      나타난 뒤 흐른 시간(ms). 주면 통 튀어나온다(0.6 → 1.1 → 1.0, 140ms) — 그리기 전용
 *   back     폭발 뒤에 먼저 그릴 것(예: 더 큰 주황 폭발) — (p, r) => {} , 같은 도트 층에
 * 반환 { r, ry, size } (r = 가로 반지름, size 0 = 글씨 안 그림). 여러 줄은 '\n'.
 */
export function burstLabel(g, text, x, y, { size = 30, minSize = 18, color = PAL.white, fill = PAL.yellow, spikes = 12, lw = 3, r = null, ry = null, minR = 0, maxR = 140, layer = true, cache = null, alpha = 1, back = null, pop = null } = {}) {
  let s = pxSize(size);
  let R = r;
  let Ry = ry ?? r;
  if (R == null) {
    let fit = { rx: 0, ry: 0 };
    if (text) {
      for (; ; s -= 6) { // 상한 안에 들어가는 가장 큰 글씨. 최소 크기로도 넘으면 구름이 상한을 넘는다
        fit = burstFit(text, s);
        if (Math.max(fit.rx, fit.ry) <= maxR || s - 6 < Math.max(12, pxSize(minSize))) break;
      }
    }
    R = Math.max(minR, fit.rx);
    Ry = Math.max(fit.ry, Math.ceil(R * BURST_FLAT));
  } else s = text ? burstTextSize(text, R, size, minSize, Ry) : 0;
  const full = R;
  const fullY = Ry;
  if (pop != null) { // 통 튀어나옴: 0.6 → 1.1 → 1.0 (글씨는 다 커진 뒤에 — 도트 글씨는 6의 배수로만 커진다)
    const k = popScale(pop);
    R = Math.max(4, full * k);
    Ry = Math.max(4, fullY * k);
    if (pop < 50) s = 0;
  }
  // 구름 가운데 = 보이는 글씨 상자의 가운데(외곽선 아래 그림자 때문에 상자가 (x, y) 에서 한두 px 치우친다), 2px 칸에 맞춰
  let cx = x;
  let cy = y;
  if (text && s) {
    const b = burstBox(text, s);
    cx += Math.round((b.x0 + b.x1) / 4) * 2;
    cy += Math.round((b.y0 + b.y1) / 4) * 2;
  }
  const draw = (p) => {
    back?.(p, R);
    burst(p, cx, cy, R, fill, spikes, lw, Ry);
  };
  const pad = Math.ceil(Math.max(R, Ry) * 1.6) + 8;
  if (layer) pixelLayer(g, draw, { box: { x: x - pad, y: y - pad, w: 2 * pad, h: 2 * pad }, cache, alpha });
  else draw(g);
  if (text && s) labelLines(g, text, x, y, s, color);
  return { r: full, ry: fullY, size: s };
}

/**
 * 창틀(말풍선·팻말)을 글씨에 맞춰 키운 크기: 글씨 상자 + 사방 여백 12% 이상. 원래보다 작게는 안 줄인다(가운데 기준으로 키움).
 * inset = 창틀 테두리(좌우 ex, 위 et, 아래 eb) 두께
 */
function fitBox(x, y, w, h, text, size, { ex = 2, et = 2, eb = 2, keepY = false } = {}) {
  if (text === '' || text == null) return { x, y, w, h };
  const b = textBox(text, { size, bold: true, outline: true, gap: lineGap });
  const hw = Math.max(-b.x0, b.x1); // 가운데에 그리므로 넓은 쪽 기준
  const hh = Math.max(-b.y0, b.y1);
  const needW = Math.ceil((2 * hw) / 0.76) + 2 * ex;
  const needH = Math.ceil((2 * hh) / 0.76) + et + eb;
  const nw = Math.max(w, needW);
  const nh = Math.max(h, needH);
  return { x: x - (nw - w) / 2, y: keepY ? y - (nh - h) : y - (nh - h) / 2, w: nw, h: nh };
}

/**
 * pxFrame 에 글씨를 직접 얹는 곳(목표 쪽지·숫자판)용: 글씨가 여백 12% 넘게 들어가도록 키운 [x, y, w, h].
 * 원래 상자보다 작게는 안 줄이고 가운데 기준으로 키운다. depth = pxFrame 의 depth(아래 두께 칸), ink = 외곽선 유무.
 *   예) const goal = pxFrame(g, ...frameFor(96, 100, 168, 42, text, 24, { depth: 2 }), { color: 'cream', depth: 2 });
 */
export function frameFor(x, y, w, h, text, size, { depth = 0, u = 2, ink = true } = {}) {
  const e = ink ? u : 0;
  const b = fitBox(x, y, w, h, text, size, { ex: e, et: e, eb: e + depth * u });
  return [b.x, b.y, b.w, b.h];
}

// 글꼴에 없는 기호 → 도트 아이콘(pixel.js)으로 그린다
const GLYPH_ICON = { '✓': 'check', '✔': 'check', '✕': 'cross', '✗': 'cross', '✖': 'cross', '✋': 'hand', '★': 'star', '☆': 'starEmpty', '♥': 'heart', '❤': 'heart' };
/**
 * 외곽선 있는 도트 글씨(Galmuri, 18 이상은 Bold). 외곽선 = 잉크 1칸 8방향 + 아래 그림자 1칸(둥근 stroke 없음).
 * size 는 6의 배수로 맞춰 그린다(pxSize). y = 글자 모양의 세로 가운데. 기호 하나(✓ ✕ ✋ ★ ♥)는 도트 아이콘으로.
 */
export function label(g, s, x, y, size = 32, fill = PAL.white, align = 'center') {
  if (HUSH && pxSize(size) >= HUSH.min && y > HUSH.y0 && y < HUSH.y1) return;
  drawLabel(g, s, x, y, size, fill, align);
}
// 판정 창이 떠 있는 동안(main.js drawVerdict) 리본·결과 포즈 캐릭터가 서는 높이의 장면 글씨("꽈당!" 같은 외침)는 그리지 않는다.
// 판정 창이 같은 내용을 칸마다 다시 보여 주는데, 장면 글씨가 그 뒤에서 리본·캐릭터와 겹쳐 읽혔다.
// 폭발 글씨(burstLabel)·말풍선·팻말·숫자판은 그대로 둔다(틀만 남으면 더 어색하다). band = { y0, y1, min(글자 크기) } 또는 null.
let HUSH = null;
export function hushLabels(band) {
  HUSH = band || null;
}
function drawLabel(g, s, x, y, size = 32, fill = PAL.white, align = 'center') {
  const icon = HAS_DOM && GLYPH_ICON[s];
  if (icon) {
    const u = Math.max(2, Math.round(size / 10));
    spr(g, icon, x, y, u, { anchor: align === 'left' ? 'left' : align === 'right' ? 'right' : 'center' });
    return;
  }
  ptext(g, s, x, y, { size, bold: pxSize(size) >= 18, color: fill, outline: INK, align });
}

// ---------- 캐릭터 스프라이트 ----------
// 브라우저에서 setSprites()로 그림을 넣어 주면 bean()이 도형 대신 12지신 캐릭터를 그린다.
// PAL.me → 내 캐릭터, PAL.opp → 상대 캐릭터, 그 밖의 색(구경꾼·조연) → 남은 캐릭터 중 색마다 고정 배정.
// 각 캐릭터는 그림 한 장(Image) 또는 자세 묶음 { base, idle, cheer, surprised, happy, sad, dizzy, effort, reach,
// walkA, pass, walkB, grab } (client/art/chars/<id>/<자세>.png). 자세 그림이 아직 없으면 idle → base 순으로 대신한다.
let sprites = null;
const asSet = (v) => (!v ? null : 'naturalWidth' in v || 'complete' in v ? { base: v } : v);
export function setSprites({ me, opp, extras = [] }) {
  sprites = { me: asSet(me), opp: asSet(opp), extras: extras.map(asSet).filter(Boolean), byColor: new Map() };
}
/** 지금까지 그려진 구경꾼(나·상대 말고) 캐릭터 묶음 — 그 캐릭터 자세도 판 시작 전에 받아 두려고 main.js가 쓴다 */
export function spriteSetsInUse() {
  return sprites ? [...sprites.byColor.values()] : [];
}
function spriteFor(color) {
  if (!sprites) return null;
  if (color === PAL.me) return sprites.me;
  if (color === PAL.opp) return sprites.opp;
  if (!sprites.extras.length) return null;
  if (!sprites.byColor.has(color)) sprites.byColor.set(color, sprites.extras[sprites.byColor.size % sprites.extras.length]);
  return sprites.byColor.get(color);
}
const clock = () => globalThis.performance?.now?.() ?? 0;
// 그림 잠금: 판이 시작될 때 "지금 준비된 그림"을 고정해 두면 그 판이 끝날 때까지 늦게 도착한 그림이 끼어들지 않는다
// (도형 → 그림, 기본 배경 → 변형 같은 판 중간 교체 금지). null이면 잠금 없음.
let LOCK = null;
const ready = (img) => !!(img?.complete && img.naturalWidth) && (!LOCK || LOCK.has(img));
const probe = (k) => globalThis.__artProbe?.(k); // 검사 도구용: 그리려던 그림이 없어서 대신 그린 순간을 센다

// 자세 그림(256², 발 y=252, 기본 자세 키 ≈180px) → 예전 한 장 그림(키 256px 꽉 참)과 같은 크기로 보이게 키운다.
const POSE_BODY = 180;
const POSE_FEET = 252;
const WALK = ['walkA', 'pass', 'walkB', 'pass'];
const RUN = ['runA', 'runB'];
/**
 * 선택 자세(기본 12자세 밖의 그림) → 그 그림이 없는 캐릭터가 대신 쓰는 자세. 여기 적힌 이름은 bean(…, { pose }) 에 그대로 쓴다.
 * 그림은 client/art/chars/<id>/<자세>.png + node tools/poses-manifest.mjs (있는 캐릭터만 그 그림, 나머지·노드 검사·받기 전에는 대신 자세).
 * 게임은 쓰는 선택 자세를 정의의 poses: [...] 에 적는다 — 적힌 것만 판 시작 전에 받는다(안 적으면 대신 자세로만 그려진다).
 * 추가 방법: docs/MINIGAME_GUIDE.md 8-1.
 */
export const POSE_FALLBACK = {
  grabHappy: 'grab', grabSad: 'grab', // grab 과 몸이 같고 얼굴만 다르다(도구를 쥔 채 웃음·울상)
  strike: 'reach', point: 'grab', push: 'grab', pull: 'grab', runA: 'walkA', runB: 'walkB', jump: 'pass', ride: 'grab',
};
/** 선택 자세 이름 → 그림이 하나도 없을 때의 기본 자세('ride' → 'grab'). 선택 자세가 아니면 그대로. */
export function basePose(pose) {
  let key = pose;
  for (let i = 0; i < 4 && POSE_FALLBACK[key]; i++) key = POSE_FALLBACK[key];
  return key;
}
// 표정 흔들림·효과(별·느낌표)를 안 붙이는 자세: 옆모습 + 선택 자세 전부(도구·탈것과 맞물려 있어 몸이 따로 튀면 안 된다)
const SIDE = new Set(['walkA', 'pass', 'walkB', 'grab', ...Object.keys(POSE_FALLBACK)]);
const OPT_POSE = { side: 'pass', grab: 'grab', reach: 'reach', cheer: 'cheer' };
function poseKey(set, mood, pose, squash, now) {
  if (pose === 'walk') return WALK[Math.floor(now / 125) % 4]; // 8fps
  // 달리기: 두 장이 다 있을 때만(한 장만 번갈면 절뚝인다), 아니면 걷기 네 장 그대로
  if (pose === 'run') return ready(set.runA) && ready(set.runB) ? RUN[Math.floor(now / 125) % 2] : WALK[Math.floor(now / 125) % 4];
  if (pose === 'cheer') return Math.floor(now / 330) % 2 ? 'happy' : 'cheer';
  if (pose === 'walkA' || pose === 'walkB') return pose; // 걷기 낱장을 직접 고른다 — 게임이 제 박자(예: hurdle 85~100ms)로 번갈 때
  if (OPT_POSE[pose]) return OPT_POSE[pose];
  if (POSE_FALLBACK[pose]) { // 선택 자세: 이 캐릭터에 그 그림이 없으면(또는 아직 못 받았으면) 대신 자세로
    let key = pose;
    for (let i = 0; i < 4 && POSE_FALLBACK[key] && !ready(set[key]); i++) key = POSE_FALLBACK[key];
    return key;
  }
  if (mood === 'happy') return 'happy';
  if (mood === 'sad') return 'sad';
  if (mood === 'ouch') return 'dizzy';
  if (mood === 'surprised') return 'surprised';
  if (mood === 'focus') return squash > 0.02 ? 'effort' : 'idle';
  return 'idle';
}

// ---------- 변형 한도 (캐릭터·소품 공통 — 게임이 어떤 값을 주든 여기서 막는다) ----------
// 회장: "잡은 뒤 캐릭터가 찌그러져 보인다 · 빵이 깨져 보인다". 값은 게임이 아니라 그리는 길목에서 한 번에 묶는다.
//   캐릭터 눌림·늘어남: 오래 가는 값은 ±7% 까지. 웅크림·착지처럼 한순간(120ms 안)만 ±10% — bean(…, { peak: 그 일이 일어난 뒤 ms }) 로 알릴 때만.
//   캐릭터 기울임(lean): 줄마다 미는 대신(얼굴이 평행사변형으로 비뚤어진다) 발을 축으로 몸 전체를 살짝 돌린다, 6° 까지.
//   그림 소품: 가로·세로 같은 배율로만. 눌림·늘어남은 ±6% · 120ms 안(drawPic 의 stretch + peak)만.
export const DEFORM = { squash: 0.07, peak: 0.1, peakMs: 120, lean: 0.105, prop: 0.06 };
/** 지금 허용되는 눌림 한도: peak(ms) 가 0~120 이면 잠깐 0.10(끝 40ms 동안 0.07 로 내려온다), 아니면 0.07 */
function squashLimit(peak) {
  if (!(peak >= 0) || peak >= DEFORM.peakMs) return DEFORM.squash;
  const fade = DEFORM.peakMs - 40;
  return peak <= fade ? DEFORM.peak : DEFORM.peak - (DEFORM.peak - DEFORM.squash) * ((peak - fade) / 40);
}
/** 한도의 60% 까지는 그대로, 그 위는 부드럽게 눌러 한도에 붙인다(딱 자르면 출렁임이 평평하게 멈춘 것처럼 보인다) */
export function softLimit(v, lim) {
  const a = Math.abs(v);
  const knee = lim * 0.6;
  if (a <= knee) return v;
  return Math.sign(v) * (knee + (lim - knee) * Math.tanh((a - knee) / (lim - knee)));
}
const clampTo = (v, lim) => (v < -lim ? -lim : v > lim ? lim : v);
// 검사 도구·개발 화면에 알림(게임이 그리기 규칙을 어겼을 때). 검사 도구가 없으면 개발 주소에서만 콘솔에 한 번씩.
const WARNED = new Set();
function artWarn(kind, key, msg, extra) {
  if (globalThis.__artWarn) return void globalThis.__artWarn({ kind, key, msg, ...extra });
  const id = `${kind}:${key}`;
  if (WARNED.has(id) || !/^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname ?? '')) return;
  WARNED.add(id);
  console.warn(`[그리기 규칙] ${kind} ${key} — ${msg}`);
}

// 이번 프레임에 그릴 자세 그림과 변환(위치·찌그러짐·흔들림). drawSprite 와 손 쥐기(gripPaw·handOf)가 같은 값을 쓴다.
function spriteFrame(set, x, y, s, { mood, flip, squash = 0, pose, lean = 0, peak = -1 }, quiet = false) {
  const now = clock();
  const key = poseKey(set, mood, pose, squash, now);
  let img = set[key];
  // 자세 그림이 없으면 idle(같은 크기 기준)로만 대신한다. 한 장 그림(base)은 자세 묶음이 없는 경우(개발 도구)에만.
  if (!ready(img)) { if (!quiet) probe(`sprite:${key}`); img = set.idle; }
  const posed = ready(img);
  if (!posed && set.base && !set.idle) img = set.base;
  if (!ready(img)) { if (!quiet) probe('sprite:none'); return null; }
  const shown = posed && img === set[key] ? key : posed ? 'idle' : null; // 실제로 그려지는 자세 이름
  const side = posed && SIDE.has(key) && img === set[key];
  const h = 108 * s; // 보이는 몸 키
  const lim = squashLimit(peak);
  const sq = softLimit(squash || 0, lim);
  let dy = 0;
  let sx = 1 + sq;
  let sy = 1 - sq;
  let rot = 0;
  if (!side) {
    if (mood === 'happy') dy = -Math.abs(Math.sin(now / 160)) * 8 * s;
    else if (mood === 'surprised') { sy += 0.04; sx -= 0.03; } // 놀람: 살짝만 쭉(예전 +8%/−5% 는 게임의 늘임과 더해져 길쭉하게 찌그러졌다)
    else if (mood === 'sad' && !posed) { sy -= 0.05; sx += 0.04; }
    else if (mood === 'ouch') rot = Math.sin(now / 50) * 0.12;
    else if (mood === 'focus') { sx += Math.sin(now / 40) * 0.015; }
  }
  // 표정 몫까지 더한 뒤에도 한도 안(가로·세로 각각)
  sx = 1 + clampTo(sx - 1, lim);
  sy = 1 + clampTo(sy - 1, lim);
  // lean = 몸 기울임: 발을 축으로 몸 전체를 살짝 돌린다(6° 까지). 예전엔 줄마다 옆으로 밀어(shear) 얼굴이 비뚤어졌다. + = 바라보는 쪽으로 숙임
  rot += clampTo(lean || 0, DEFORM.lean) * (flip ? -1 : 1);
  return { img, key: shown, posed, side, h, dy, sx: sx * (flip ? -1 : 1), sy, rot, now };
}
// 그림 좌표(256²)의 점 (px, py) → 화면 좌표 (자세 그림일 때만)
function framePoint(f, x, y, px, py) {
  const k = f.h / POSE_BODY; // 그림 1칸 = k 화면 px
  const ly = (py - POSE_FEET) * k * f.sy;
  const lx = (px - 128) * k * f.sx;
  const c = Math.cos(f.rot);
  const sn = Math.sin(f.rot);
  return { x: x + lx * c - ly * sn, y: y + f.dy + lx * sn + ly * c };
}

function drawSprite(g, set, x, y, s, { mood, flip, squash, pose, lean, peak }) {
  const f = spriteFrame(set, x, y, s, { mood, flip, squash, pose, lean, peak });
  if (!f) return false;
  const img = toned(f.img, CHAR_TONE); // 캐릭터는 살짝만 — 진하게 입히면 그늘진 것처럼 보인다(회장 피드백)
  const { side, h, dy, sy, now, posed } = f;
  g.save();
  g.translate(x, y + dy);
  shadow(g, 0, 2 - dy, 34 * s);
  evenChar(g, set.id);
  g.rotate(f.rot);
  g.scale(f.sx, sy);
  if (posed) {
    const size = (h * 256) / POSE_BODY;
    globalThis.__sceneRec?.('char', g, { who: set === sprites?.me ? 'me' : set === sprites?.opp ? 'opp' : 'x', id: set.id, img: f.img, box: [-size / 2, (-size * POSE_FEET) / 256, size, size], hop: dy, s, pose: f.key });
    drawCrisp(g, img, -size / 2, (-size * POSE_FEET) / 256, size, size);
  } else drawCrisp(g, img, -h / 2, -h, h, h);
  g.imageSmoothingEnabled = true;
  g.restore();
  if (side) return true;
  // 효과 (진짜 표정 그림이 있으면 눈물처럼 겹치는 것은 뺀다)
  const top = y + dy - h * sy;
  if (mood === 'happy') {
    // 기쁨 별: 매끈한 벡터 별 대신 위쪽 띠와 같은 도트 별(화풍 통일 — 회장 피드백)
    pxIcon(g, 'star', x - 34 * s, top + 14 * s, 2);
    pxIcon(g, 'star', x + 36 * s, top + 4 * s, 1);
  } else if (mood === 'sad') {
    if (!posed) ellipse(g, x + (flip ? -1 : 1) * 22 * s, top + h * 0.52, 4 * s, 6 * s, '#7cc6ff', 2);
  } else if (mood === 'ouch') {
    for (let i = 0; i < 3; i++) {
      const a = now / 200 + (i * Math.PI * 2) / 3;
      pxIcon(g, 'star', x + Math.cos(a) * 30 * s, top + 6 * s + Math.sin(a) * 8 * s, 1);
    }
  } else if (mood === 'surprised') {
    label(g, '!', x + (flip ? -1 : 1) * 40 * s, top + 10 * s, 26 * s, PAL.red);
  } else if (mood === 'focus') {
    // 땀방울은 콩 도형 전용 — 자세 그림(넓은 머리·귀)에선 머리 밖 허공에 떠서 "뜬금없는 타원"이 된다(장작 패기 화면 왼쪽 끝)
    if (!posed) ellipse(g, x + (flip ? 1 : -1) * 34 * s, top + 20 * s, 3.5 * s, 5 * s, '#9fd8ff', 2);
  }
  return true;
}

/**
 * 주인공 캐릭터. 나는 주황(PAL.me), 상대는 파랑(PAL.opp) — 브라우저에선 고른 12지신 그림으로 그려진다.
 *   s     크기 배율 (1 = 몸 높이 약 80px)
 *   mood  'happy' | 'sad' | 'surprised' | 'focus' | 'ouch'
 *   look  눈동자 방향 -1..1
 *   squash 눌림(+ 납작 · − 길게). 발바닥 기준. 게임이 얼마를 주든 ±0.07 안으로 부드럽게 묶인다(DEFORM) — 캐릭터가 찌그러져 보이면 안 된다
 *   peak  (선택) 웅크림·착지가 일어난 뒤 흐른 시간(ms). 0~120 인 동안만 눌림 한도가 ±0.10 으로 잠깐 넓어진다. handOf·gripPaw 에도 같은 값을 준다
 *   lean  몸 기울임(발을 축으로 몸 전체를 돌린다, 0.1 ≈ 6° = 한도). + = 바라보는 쪽으로 숙임, − = 뒤로 젖힘. handOf·gripPaw 에도 같은 값을 준다
 *   pose  (선택) 'walk' 옆모습 걷기 반복(125ms) | 'walkA'·'walkB' 걷기 낱장 직접(게임이 제 박자로 번갈 때) | 'side' 옆모습 서기 | 'grab' 옆모습 두 팔 앞으로 | 'reach' 두 팔 위로 | 'cheer' 만세 반복.
 *         선택 자세(그 그림이 있는 캐릭터만, 없으면 POSE_FALLBACK 의 대신 자세): 'grabHappy'·'grabSad' 쥔 채 웃음·울상 |
 *         'strike' | 'point' | 'push' | 'pull' | 'run'(runA·runB 반복) | 'jump' | 'ride'. 게임 정의 poses: [...] 에 적어야 미리 받는다.
 *         옆모습은 오른쪽을 본다(flip이면 왼쪽). 없으면 mood에 맞는 앞모습 표정 그림.
 */
export function bean(g, x, y, s = 1, { color = PAL.me, mood = 'happy', flip = false, look = 0, squash = 0, pose, lean = 0, peak = -1 } = {}) {
  [x, y, s] = placedChar(color, x, y, s); // 장면 자료(scene.json)의 변형별 그리기 보정 — 판정과 무관
  const set = spriteFor(color);
  if (set && drawSprite(g, set, x, y, s, { mood, flip, squash, pose, lean, peak })) return;
  squash = softLimit(squash || 0, squashLimit(peak));
  g.save();
  g.translate(x, y);
  if (lean) g.rotate(clampTo(lean, DEFORM.lean) * (flip ? -1 : 1));
  g.scale(s * (flip ? -1 : 1) * (1 + squash), s * (1 - squash));
  shadow(g, 0, 2, 34);
  // 발
  ellipse(g, -16, -2, 12, 7, color, 4);
  ellipse(g, 16, -2, 12, 7, color, 4);
  // 몸
  ellipse(g, 0, -40, 34, 40, color, 4);
  ellipse(g, -12, -60, 8, 12, 'rgba(255,255,255,0.45)', 0, -0.5);
  // 볼
  ellipse(g, -20, -34, 7, 4, 'rgba(255,90,120,0.45)', 0);
  ellipse(g, 20, -34, 7, 4, 'rgba(255,90,120,0.45)', 0);
  // 눈
  const ex = look * 3;
  if (mood === 'focus') {
    line(g, -18, -50, -6, -46, 4);
    line(g, 18, -50, 6, -46, 4);
    circle(g, -11 + ex, -42, 4, INK, 0);
    circle(g, 11 + ex, -42, 4, INK, 0);
  } else if (mood === 'ouch') {
    line(g, -16, -48, -6, -42, 4); line(g, -16, -42, -6, -48, 4);
    line(g, 6, -48, 16, -42, 4); line(g, 6, -42, 16, -48, 4);
  } else {
    const r = mood === 'surprised' ? 8 : 7;
    ellipse(g, -11, -45, r - 1, r, PAL.white, 3);
    ellipse(g, 11, -45, r - 1, r, PAL.white, 3);
    circle(g, -11 + ex, -44, 3.5, INK, 0);
    circle(g, 11 + ex, -44, 3.5, INK, 0);
  }
  // 입
  g.beginPath();
  if (mood === 'happy') g.arc(0, -30, 8, 0.15 * Math.PI, 0.85 * Math.PI);
  else if (mood === 'sad' || mood === 'ouch') g.arc(0, -22, 7, 1.15 * Math.PI, 1.85 * Math.PI);
  else if (mood === 'surprised') g.ellipse(0, -27, 5, 7, 0, 0, Math.PI * 2);
  else { g.moveTo(-6, -27); g.lineTo(6, -27); }
  g.lineWidth = 3.5;
  g.strokeStyle = INK;
  g.lineCap = 'round';
  g.stroke();
  g.restore();
}

// ---------- 게임별 생성 그림 (client/art/games/<게임id>/<이름>.png, 배경은 .webp) ----------
// 게임 모듈에 assets: ['bg', 'toaster'] 처럼 적어 두면, 그 게임이 출제될 때(라운드 공지) 그 그림 + 이번 판 배경 변형 하나만 받는다.
// 그리기에서는 pic('toast/bg')로 꺼내 쓰고, 없으면(노드 검사) 도형 그림으로 대신한다.
// 브라우저에서는 판 시작 전에 다 받아 두고(main.js), 판이 시작되면 lockPics()로 고정해 판 중간에 그림이 바뀌지 않는다.
const PICS = new Map();
const isBg = (key) => /\/bg\d*$/.test(key);

// 그림 주소의 내용 해시(?v=): 서버 /asset-versions.json. 해시가 붙은 주소는 브라우저가 오래(1년) 캐시한다.
let VERSIONS = null;
let versionsReq = null;
export function loadVersions() {
  if (typeof fetch === 'undefined' || typeof Image === 'undefined') return Promise.resolve({});
  versionsReq ??= fetch('asset-versions.json')
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((m) => (VERSIONS = m ?? {}));
  return versionsReq;
}
/** client/ 기준 경로 → 해시가 붙은 주소 (해시를 모르면 그대로) */
export function assetUrl(rel) {
  const v = VERSIONS?.[rel];
  return v ? `${rel}?v=${v}` : rel;
}
// 해시 목록을 너무 오래 기다리지는 않는다(못 받으면 해시 없이 — 그래도 ETag로 304는 된다).
const versionsSoon = () => Promise.race([loadVersions(), new Promise((r) => setTimeout(r, 1500))]);

/**
 * 그림 한 장(키 '<게임>/<이름>' 또는 'chars/<id>/<자세>' 같은 art/ 아래 경로)을 받는다. 같은 키는 한 번만.
 * 배경(bg·bg2·bg3)은 WebP를 먼저, 실패하면 PNG. low: 미리 받기(낮은 우선순위).
 * 돌려주는 Promise는 성공·실패 상관없이 끝나면 풀린다(실패해도 게임은 도형으로 돈다).
 */
const LOADING = new Map();
export function loadImage(path, { low = false, map = PICS, key = path, webp = false } = {}) {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  if (LOADING.has(path)) {
    const img = map.get(key);
    if (img && !low) img.fetchPriority = 'high';
    return LOADING.get(path);
  }
  const img = new Image();
  img.decoding = 'async';
  img.fetchPriority = low ? 'low' : 'high';
  map.set(key, img);
  const job = versionsSoon().then(() => new Promise((done) => {
    const tryLoad = (ext, fallback) => {
      img.onload = () => {
        // decode()까지 끝나야 첫 그리기에서 끊김이 없다
        (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => done(img));
      };
      img.onerror = () => (fallback ? tryLoad(fallback, null) : done(null));
      img.src = assetUrl(`art/${path}.${ext}`);
    };
    tryLoad(webp ? 'webp' : 'png', webp ? 'png' : null);
  }));
  LOADING.set(path, job);
  return job;
}

/** 이 게임의 그림 키 목록. 배경은 이번 판 변형(sceneName) 하나만 — 기본 bg로 대신 그리지 않는다. */
export function sceneKeys(def, sceneName = 'bg') {
  return (def?.assets ?? []).map((name) => `${def.id}/${name === 'bg' ? sceneName : name}`);
}
/** 그림들을 받는다(게임 그림 키 목록). 모두 끝나면(성공/실패) 풀린다. */
export function loadPics(keys, { low = false } = {}) {
  return Promise.all(keys.map((key) => loadImage(`games/${key}`, { low, key, webp: isBg(key) })));
}
/** (개발 도구용) 여러 게임의 그림을 배경 변형까지 전부 받는다. */
export async function preloadPics(defs) {
  if (typeof Image === 'undefined') return;
  await loadVariants();
  const keys = [];
  for (const def of defs) {
    for (const name of def.assets ?? []) {
      keys.push(`${def.id}/${name}`);
      if (name === 'bg') for (const v of variantsOf(def.id)) if (v.name !== 'bg') keys.push(`${def.id}/${v.name}`);
    }
  }
  await loadPics(keys);
}
export function pic(key) {
  // 이번 판 배경 변형: 게임 코드는 '<id>/bg'만 부르고, 여기서 고른 변형(bg2·bg3)으로 바꿔 준다. 변형이 없으면 기본 bg로 되돌리지 않는다.
  const real = SCENE.id && SCENE.name !== 'bg' && key === `${SCENE.id}/bg` ? `${SCENE.id}/${SCENE.name}` : key;
  const img = PICS.get(real);
  if (ready(img)) return img;
  probe(real);
  return null;
}

/**
 * 판 시작 때 부른다: 지금 보일 준비가 된 그림(게임 그림 + 캐릭터 자세)만 이번 판에 쓴다.
 * 판 중간에 늦게 도착한 그림은 다음 판부터 보인다. unlockPics()로 푼다.
 */
export function lockPics() {
  LOCK = null;
  const set = new Set();
  for (const img of PICS.values()) if (ready(img)) set.add(img);
  if (sprites) {
    for (const s of [sprites.me, sprites.opp, ...sprites.extras]) for (const img of Object.values(s ?? {})) if (ready(img)) set.add(img);
  }
  LOCK = set;
}
export function unlockPics() {
  LOCK = null;
}

// ---------- 배경 변형 + 장면 조명 ----------
// client/art/games/variants.json (tools/bg-variants.mjs install 이 만든다):
//   { "<id>": [{ name: 'bg'|'bg2'|'bg3', theme, tone: { tint, alpha, shadow: { rgb, alpha, stretch } } | null }] }
// 판마다 서버가 변형을 하나 골라 라운드 메시지(variant·scene)로 보내므로 두 사람이 같은 배경을 본다.
// 조명 톤은 캐릭터 스프라이트·소품 그림에 덮어(source-atop) 배경 빛과 맞추고, 바닥 그림자 색·길이도 바꾼다.
// ctx.filter는 Safari에서 안 되므로 쓰지 않고, 톤 입힌 사본을 그림마다 한 번 만들어 캐시한다.
let VARIANTS = {};
let variantsReq = null;
export function loadVariants() {
  if (typeof fetch === 'undefined' || typeof Image === 'undefined') return Promise.resolve(VARIANTS);
  variantsReq ??= fetch('art/games/variants.json')
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((m) => (VARIANTS = m ?? {}));
  return variantsReq;
}
/** 게임의 배경 변형 목록 (매니페스트가 없으면 원래 bg 하나) */
export function variantsOf(id) {
  return VARIANTS[id]?.length ? VARIANTS[id] : [{ name: 'bg', tone: null }];
}
/** seed → 변형 번호(0..n-1). 서버(라운드 메시지의 variant)와 개발 도구가 같은 식을 쓴다. */
export function variantIndex(seed, n) {
  let h = Math.imul((seed >>> 0) ^ 0x5bd1e995, 0x27d4eb2d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) % Math.max(1, n);
}
/** 라운드 seed → 변형 번호(0부터). 같은 seed면 어느 폰에서나 같다. (개발 도구용 — 게임은 서버가 고른 번호를 쓴다) */
export function pickVariant(id, seed) {
  return variantIndex(seed, variantsOf(id).length);
}
const SCENE = { id: null, name: 'bg', tone: null, lit: false };
/**
 * 이번 판 장면을 정한다. index 생략 시 원래 bg. id 없이 부르면 해제.
 * scene({ name, tone })을 주면 매니페스트 대신 그 값을 쓴다(서버가 라운드 메시지로 보낸 것 — 매니페스트 도착 순서와 무관).
 */
export function setScene(id = null, index = 0, scene = null) {
  const list = id && !scene ? variantsOf(id) : null;
  const v = scene ?? (list ? list[index] ?? list[0] : null);
  SCENE.id = id;
  SCENE.name = v?.name ?? 'bg';
  SCENE.tone = v?.tone?.alpha ? v.tone : null;
  loadSceneData(id); // 이 게임의 장면 기준선(scene.json) — 없으면 게임 상수 그대로
}

// ---------- 장면 기준선 (scene anchors) ----------
// client/art/games/<id>/scene.json — 배경 변형마다 "땅·탁자 윗면이 그림의 어디인가"를 자료로 둔다(장면 맞춤 도구 /compose.html 이 고쳐 쓴다).
//   { base: { ground: 470 },                         게임 코드 상수가 가정하는 선(논리 y, 또는 [[x,y],…] 꺾은선)
//     actors: { me: { on: 'ground' }, 'tag:hurdle': { on: 'ground' } },   검사기용 선언(누가 어느 선 위에 서는가)
//     variants: { bg2: { lines: { ground: 522 }, place: { me: { dx, dy, scale } }, horizon, safe: [x0,y0,x1,y1], note } } }
// 판정은 절대 이 값을 읽지 않는다 — 그리기만: 게임은 scene.dy()(변형 선 − 기준 선)만큼 그리는 y를 옮긴다.
// place 는 캐릭터(bean)·그림 소품(drawPic)에 자동으로 더해지는 변형별 미세 보정이다.
const SCENE_DATA = new Map();
const sceneDataReq = new Map();
export function loadSceneData(id) {
  if (!id || typeof fetch === 'undefined' || typeof Image === 'undefined') return Promise.resolve(null);
  if (!sceneDataReq.has(id)) {
    sceneDataReq.set(id, fetch(`art/games/${id}/scene.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d) => { if (!SCENE_DATA.has(id)) SCENE_DATA.set(id, d); return SCENE_DATA.get(id); }));
  }
  return sceneDataReq.get(id);
}
/** (도구·테스트용) 장면 자료를 직접 넣는다 — 장면 맞춤 도구가 저장 전 값을 바로 그려 볼 때 쓴다. */
export function setSceneData(id, data) {
  SCENE_DATA.set(id, data ?? null);
}
const sceneCur = () => (SCENE.id ? SCENE_DATA.get(SCENE.id) ?? null : null);
const sceneVar = () => sceneCur()?.variants?.[SCENE.name] ?? null;
/** 선 값(숫자 | [[x,y],…] 꺾은선) → x 에서의 y. 없으면 null */
export function lineY(v, x = W / 2) {
  if (typeof v === 'number') return v;
  if (!Array.isArray(v) || !v.length) return null;
  if (x <= v[0][0]) return v[0][1];
  for (let i = 1; i < v.length; i++) {
    if (x <= v[i][0]) {
      const [x0, y0] = v[i - 1];
      const [x1, y1] = v[i];
      return y0 + ((y1 - y0) * (x - x0)) / Math.max(1e-6, x1 - x0);
    }
  }
  return v[v.length - 1][1];
}
export const scene = {
  /** 이번 변형에서 선 name 의 y (x 위치). 자료가 없으면 fallback(게임 상수) */
  y(name, fallback, x) {
    return lineY(sceneVar()?.lines?.[name], x) ?? fallback ?? lineY(sceneCur()?.base?.[name], x) ?? 0;
  },
  ground(x, fallback) { return scene.y('ground', fallback, x); },
  surface(name, fallback, x) { return scene.y(name, fallback, x); },
  /** 그리기 전용 보정: (이번 변형의 선) − (게임 상수가 가정한 선). 2px 격자에 맞춘다. 자료가 없으면 0 */
  dy(name = 'ground', x) {
    const b = lineY(sceneCur()?.base?.[name], x);
    const v = lineY(sceneVar()?.lines?.[name], x);
    return b == null || v == null ? 0 : Math.round((v - b) / 2) * 2;
  },
  /** 깊이 배율: 소실선(horizon)에서 0, 이번 변형의 땅 선에서 1. horizon 자료가 없으면 fallback */
  scale(y, fallback = 1) {
    const h = sceneVar()?.horizon;
    const gy = lineY(sceneVar()?.lines?.ground) ?? lineY(sceneCur()?.base?.ground);
    if (typeof h !== 'number' || gy == null || gy - h < 1) return fallback;
    return Math.max(0.3, Math.min(2, (y - h) / (gy - h)));
  },
  /** 변형별 미세 보정 { dx, dy, k } — 'me' | 'opp' | 'pic:<이름>' | 'tag:<이름>' */
  place(name) {
    const p = sceneVar()?.place?.[name];
    return { dx: p?.dx ?? 0, dy: p?.dy ?? 0, k: p?.scale ?? 1 };
  },
  /** 코드로 그리는 소품의 밑점 (x, y) → 선 보정(on) + 미세 보정을 더한 { x, y, k } */
  at(name, x, y, on = 'ground') {
    const p = scene.place(`tag:${name}`);
    return { x: x + p.dx, y: y + (on ? scene.dy(on, x) : 0) + p.dy, k: p.k };
  },
  /** 검사·맞춤 도구에 "코드로 그린 소품이 여기 서 있다"고 알린다: 밑변 가운데 (x, y), 크기 w×h. 평소엔 아무 일도 안 한다 */
  tag(g, name, x, y, w, h) {
    globalThis.__sceneRec?.('tag', g, { name, x, y, w, h });
  },
  safe() { return sceneVar()?.safe ?? null; },
};
function placedChar(color, x, y, s) {
  const pl = sceneVar()?.place;
  if (!pl) return [x, y, s];
  const p = pl[color === PAL.me ? 'me' : color === PAL.opp ? 'opp' : 'x'];
  return p ? [x + (p.dx ?? 0), y + (p.dy ?? 0), s * (p.scale ?? 1)] : [x, y, s];
}
export function sceneInfo() {
  return { id: SCENE.id, name: SCENE.name, tone: SCENE.tone };
}
/** 조명 톤을 켜고 끈다 — 게임 장면을 그리는 동안만 켠다(지시문·결과 화면 캐릭터는 원래 색). */
export function sceneLight(on) {
  SCENE.lit = !!on;
}
function lit() {
  return SCENE.lit && !!SCENE.tone;
}
/**
 * 도형으로 그리는 소품 색(box·circle·poly의 fill)에 지금 장면 톤을 입힌 색. 그림의 toned()와 같은 식
 * (mul 곱하기 → tint를 alpha만큼 섞기), 투명도는 유지. 조명이 꺼져 있거나 못 읽는 색이면 그대로 돌려준다.
 * 자동으로 모든 도형에 입히지 않는다 — 신호등·판정 띠처럼 색 자체가 규칙인 것까지 바뀌면 안 되므로, 장면 소품에만 골라 쓴다.
 */
const TONE_COLORS = new Map();
function rgbOf(c) {
  if (typeof c !== 'string') return null;
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (m) {
    const h = m[1].length === 3 ? [...m[1]].map((d) => d + d).join('') : m[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1);
  }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(c);
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
}
export function toneColor(c) {
  if (!lit()) return c;
  const { tint, alpha, mul } = SCENE.tone;
  const key = `${tint}|${alpha}|${mul ?? ''}|${c}`;
  let out = TONE_COLORS.get(key);
  if (out === undefined) {
    const src = rgbOf(c);
    const t = rgbOf(tint);
    const k = rgbOf(mul) ?? [255, 255, 255];
    if (!src || !t) out = c;
    else {
      const ch = [0, 1, 2].map((i) => Math.round(((src[i] * k[i]) / 255) * (1 - alpha) + t[i] * alpha));
      out = `rgba(${ch.join(',')},${src[3]})`;
    }
    TONE_COLORS.set(key, out);
  }
  return out;
}
const TONED = new WeakMap();
// ---------- 또렷하게 키우고 줄이기 ----------
// 도트 그림을 "가장 가까운 점 복사"로만 그리면 배율이 딱 떨어지지 않을 때(폰마다 다르다) 점 크기가 들쭉날쭉해지고,
// 줄일 때는 점이 통째로 빠져 깨져 보인다. 캐릭터가 커지거나 돌 때 특히 심했다.
//   키울 때: 먼저 정수 배(2·3배)로 점을 그대로 키운 사본을 만들고, 그 사본을 부드럽게 맞춘다 → 점은 네모 그대로, 경계만 고르게.
//   줄일 때: 절반씩 평균 내 줄인 사본에서 부드럽게 맞춘다 → 점이 빠지지 않는다.
// 사본은 그림마다 한 번 만들어 두고 쓴다(오래 안 쓴 것부터 버린다).
const CRISP = new Map(); // 사본 열쇠 → { c, px }
const CRISP_ID = new WeakMap();
let crispSeq = 0;
let crispPx = 0;
const CRISP_BUDGET = 20e6; // 사본 전체 화소 수 한도(넘으면 오래된 것부터 버린다)
function crispCopy(img, iw, ih, f) {
  let id = CRISP_ID.get(img);
  if (!id) CRISP_ID.set(img, (id = ++crispSeq));
  const key = `${id}:${f}`;
  let e = CRISP.get(key);
  if (e) {
    CRISP.delete(key); // 방금 쓴 것을 맨 뒤로
    CRISP.set(key, e);
    return e.c;
  }
  const w = Math.max(1, Math.round(iw * f));
  const h = Math.max(1, Math.round(ih * f));
  const c = makeCanvas(w, h);
  if (!c) return null;
  const x = c.getContext('2d');
  if (f > 1) {
    x.imageSmoothingEnabled = false; // 정수 배: 점을 그대로 키운다
    x.drawImage(img, 0, 0, w, h);
  } else {
    // 절반씩: 딱 절반으로 줄이는 부드러운 그리기 = 네 점 평균
    const from = f < 0.5 ? crispCopy(img, iw, ih, f * 2) ?? img : img;
    x.imageSmoothingEnabled = true;
    x.drawImage(from, 0, 0, w, h);
  }
  e = { c, px: w * h };
  CRISP.set(key, e);
  crispPx += e.px;
  for (const [k, old] of CRISP) {
    if (crispPx <= CRISP_BUDGET || k === key) break;
    CRISP.delete(k);
    crispPx -= old.px;
  }
  return c;
}
// ---------- 돌린 그림: 각도별로 미리 구운 장 ----------
// 도트 그림을 몇 도 돌려 곧바로 그리면(정수 배 사본 → 한 번에 줄이며 돌리기) 외곽선 굵기가 줄마다 달라지고, 움직일 때마다 가장자리가 일렁인다.
// → 돌아간 그림은 ① 각도를 1.5° 단위로 맞추고 ② 화면 화소의 2배 크기로 먼저 돌려 그린 뒤 정확히 절반으로 평균 내 한 장으로 구워 두고
//   ③ 그 장을 화면 화소 격자에 딱 맞춰(정수 자리) 그대로 붙인다. 같은 각도·크기는 구운 장을 다시 쓴다(오래 안 쓴 것부터 버린다).
const ROT_STEP = Math.PI / 120; // 1.5°
const ROT_SS = 2;
const ROT = new Map(); // 열쇠 → { c, px }
let rotPx = 0;
const ROT_BUDGET = 16e6;
let ROT_WORK = null;
function drawRotated(g, img, T, dx, dy, dw, dh, iw, ih) {
  // 원본 한 점 → 화면 화소: 선형 부분 [a c; b d] + 원본 (0,0) 의 자리
  let a = (T.a * dw) / iw, b = (T.b * dw) / iw, c = (T.c * dh) / ih, d = (T.d * dh) / ih;
  const ox = T.a * dx + T.c * dy + T.e, oy = T.b * dx + T.d * dy + T.f;
  const cxs = ox + (a * iw + c * ih) / 2, cys = oy + (b * iw + d * ih) / 2; // 그림 가운데의 화면 자리(각도를 맞춰도 그대로)
  const th = Math.atan2(b, a);
  const dth = Math.round(th / ROT_STEP) * ROT_STEP - th;
  if (dth) {
    const co = Math.cos(dth), si = Math.sin(dth);
    [a, b, c, d] = [a * co - b * si, a * si + b * co, c * co - d * si, c * si + d * co];
  }
  const hx = (Math.abs(a) * iw + Math.abs(c) * ih) / 2, hy = (Math.abs(b) * iw + Math.abs(d) * ih) / 2;
  const cw = Math.ceil(hx) * 2 + 2, ch = Math.ceil(hy) * 2 + 2;
  if (cw * ch > 3e6) return false; // 아주 큰 그림(배경)은 예전 길로
  let id = CRISP_ID.get(img);
  if (!id) CRISP_ID.set(img, (id = ++crispSeq));
  const key = `${id}:${a.toFixed(3)},${b.toFixed(3)},${c.toFixed(3)},${d.toFixed(3)}`;
  let e = ROT.get(key);
  if (e) {
    ROT.delete(key);
    ROT.set(key, e);
  } else {
    const r = Math.max(Math.hypot(a, b), Math.hypot(c, d)) * ROT_SS; // 원본 한 점이 작업 캔버스에서 몇 점
    let k = Math.max(1, Math.min(6, Math.ceil(r - 0.02)));
    while (k > 1 && iw * ih * k * k > 6e6) k--;
    const src = crispCopy(img, iw, ih, k > 1 ? k : 1) ?? img; // (1배도 사본으로 — 검사 도구가 원본 이름을 따라간다)
    const W2 = cw * ROT_SS, H2 = ch * ROT_SS;
    if (!ROT_WORK || ROT_WORK.width < W2 || ROT_WORK.height < H2) ROT_WORK = makeCanvas(Math.max(W2, ROT_WORK?.width ?? 0), Math.max(H2, ROT_WORK?.height ?? 0));
    const out = makeCanvas(cw, ch);
    if (!ROT_WORK || !out) return false;
    const w = ROT_WORK.getContext('2d');
    w.setTransform(1, 0, 0, 1, 0, 0);
    w.clearRect(0, 0, W2, H2);
    w.imageSmoothingEnabled = true;
    w.imageSmoothingQuality = 'high';
    w.setTransform(a * ROT_SS, b * ROT_SS, c * ROT_SS, d * ROT_SS, W2 / 2 - ((a * iw + c * ih) / 2) * ROT_SS, H2 / 2 - ((b * iw + d * ih) / 2) * ROT_SS);
    w.drawImage(src, 0, 0, iw, ih);
    const o = out.getContext('2d');
    o.imageSmoothingEnabled = true;
    o.imageSmoothingQuality = 'high';
    o.drawImage(ROT_WORK, 0, 0, W2, H2, 0, 0, cw, ch); // 정확히 절반 = 네 점 평균
    if (src.__uiqaSrc) out.__uiqaSrc = src.__uiqaSrc;
    e = { c: out, px: cw * ch };
    ROT.set(key, e);
    rotPx += e.px;
    for (const [kk, old] of ROT) {
      if (rotPx <= ROT_BUDGET || kk === key) break;
      ROT.delete(kk);
      rotPx -= old.px;
    }
  }
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(e.c, Math.round(cxs - cw / 2), Math.round(cys - ch / 2));
  g.restore();
  return true;
}
/** drawImage(img, dx, dy, dw, dh) 와 같지만 어떤 배율·회전에서도 도트가 깨져 보이지 않게 그린다. */
export function drawCrisp(g, img, dx, dy, dw, dh) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!HAS_DOM || !iw || !ih || !g.getTransform) return g.drawImage(img, dx, dy, dw, dh);
  const T = g.getTransform();
  // 돌아간(가로·세로 축에서 0.6° 넘게 벗어난) 그림은 각도별로 구운 장으로
  if (Math.abs(T.a * T.b) + Math.abs(T.c * T.d) > 0.01 * (T.a * T.a + T.b * T.b + T.c * T.c + T.d * T.d) && drawRotated(g, img, T, dx, dy, dw, dh, iw, ih)) return;
  // 원본 한 점이 화면에서 몇 점이 되나
  const r = Math.max((Math.hypot(T.a, T.b) * Math.abs(dw)) / iw, (Math.hypot(T.c, T.d) * Math.abs(dh)) / ih);
  let src = img;
  if (r > 1.02) {
    // 그리는 크기 "이상"인 정수 배 사본에서 줄여 맞춘다. 예전엔 4배가 상한이라 4배 넘게 그리는 소품(거울 금테 4.6배·병아리 우리 4.7배,
    // 화면이 촘촘한 폰)은 4배 사본을 다시 1.1~1.2배 "부드럽게 키워" 점 경계가 번졌다 → 6배까지(큰 그림은 아래 화소 한도가 막는다).
    let k = Math.min(6, Math.ceil(r - 0.02));
    while (k > 1 && iw * ih * k * k > 6e6) k--; // 아주 큰 그림은 사본도 작게
    if (k > 1) src = crispCopy(img, iw, ih, k) ?? img;
  } else if (r < 0.5) {
    const f = r < 0.125 ? 0.125 : r < 0.25 ? 0.25 : 0.5;
    if (Math.min(iw, ih) * f >= 8) src = crispCopy(img, iw, ih, f) ?? img;
  }
  const was = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, dx, dy, dw, dh);
  g.imageSmoothingEnabled = was;
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document === 'undefined') return null;
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}
// 캐릭터에 입히는 장면 톤의 세기(0~1). 소품은 1(장면과 같은 빛), 캐릭터는 주인공이라 밝게 남긴다.
const CHAR_TONE = 0.3;
const PROP_TONE = 0.6; // 소품도 너무 어두우면 탁해 보인다
// 곱하기 색을 흰색 쪽으로 (1-k)만큼 밀어 어둡게 하는 정도를 줄인다.
function weakenMul(mul, k) {
  const c = rgbOf(mul);
  if (!c) return mul;
  return `rgb(${[0, 1, 2].map((i) => Math.round(255 - (255 - c[i]) * k)).join(',')})`;
}
/** 그림에 지금 장면 톤을 입힌 사본(그림·톤·세기마다 한 번 만들어 캐시). 톤이 없으면 그대로. */
function toned(img, strength = 1) {
  if (!lit() || !img?.naturalWidth) return img;
  const tone = SCENE.tone;
  const tint = tone.tint;
  const alpha = tone.alpha * strength;
  const mul = tone.mul && strength < 1 ? weakenMul(tone.mul, strength) : tone.mul;
  const tk = `${tint}|${alpha}|${mul ?? ''}`;
  let m = TONED.get(img);
  if (!m) TONED.set(img, (m = new Map()));
  let c = m.get(tk);
  if (c === undefined) {
    c = makeCanvas(img.naturalWidth, img.naturalHeight);
    if (c) {
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0);
      if (mul) {
        // 어두운 장면: 곱하기로 채도는 살리며 어둡게 → 원래 그림 모양(알파)으로 다시 잘라낸다.
        x.globalCompositeOperation = 'multiply';
        x.fillStyle = mul;
        x.fillRect(0, 0, c.width, c.height);
        x.globalCompositeOperation = 'destination-in';
        x.drawImage(img, 0, 0);
      }
      x.globalCompositeOperation = 'source-atop';
      x.globalAlpha = alpha;
      x.fillStyle = tint;
      x.fillRect(0, 0, c.width, c.height);
    }
    m.set(tk, c);
  }
  return c ?? img;
}
/**
 * 그림을 (x, y)에 w×h로 그린다. anchor: 'center' | 'bottom'(발 기준) | 'topleft'. 그렸으면 true.
 * 도트 그림이라 확대 시 뭉개지지 않게 smoothing을 끈다.
 */
export function drawPic(g, key, x, y, w, h, { anchor = 'center', flip = false, rot = 0, alpha = 1, stretch = 0, peak = -1, turn = false, grow = false, part = false, sink = null } = {}) {
  let img = pic(key);
  if (!img) return false;
  const raw = img;
  const prop = !/\/bg\d*$/.test(key);
  if (prop) img = toned(img, PROP_TONE); // 배경 말고 소품만 장면 빛에 맞춘다(약하게)
  if (sink?.by > 0) img = sunkPic(raw, img, sink) ?? img; // 눌린 버튼: 뚜껑만 받침 속으로 내린 사본(늘이지 않는다)
  const pl = prop ? sceneVar()?.place?.[`pic:${key.slice(key.indexOf('/') + 1)}`] : null;
  if (pl) { // 변형별 그리기 보정(scene.json place) — 밑변 기준으로 키운다
    const k = pl.scale ?? 1;
    x += pl.dx ?? 0;
    y += (pl.dy ?? 0) - (anchor === 'bottom' ? 0 : anchor === 'topleft' ? h * (k - 1) : (h * (k - 1)) / 2);
    if (anchor === 'topleft') x -= (w * (k - 1)) / 2;
    w *= k;
    h *= k;
  }
  g.save();
  g.globalAlpha *= alpha;
  if (anchor === 'topleft') g.translate(x + w / 2, y + h / 2);
  else if (anchor === 'bottom') g.translate(x, y - h / 2);
  else g.translate(x, y);
  if (rot) g.rotate(rot);
  if (flip) g.scale(-1, 1);
  if (prop) picRule(g, key, raw, w, h, anchor, stretch, peak, turn, grow);
  if (!part) globalThis.__sceneRec?.(prop ? 'pic' : 'bg', g, { name: key.slice(key.indexOf('/') + 1), img: raw, box: [-w / 2, -h / 2, w, h], anchor, rot }); // part = 토막 내 옮겨 그린 조각(장면 맞춤 검사는 제자리 조각만 본다)
  drawCrisp(g, img, -w / 2, -h / 2, w, h);
  g.restore();
  return true;
}
// 눌린 버튼 그림: 뚜껑(위쪽 덩이)만 받침 속으로 by(그림 px)만큼 내린 사본. 그림을 납작하게 늘이지 않고 칸을 그대로 옮긴다 —
//   뚜껑 = x0~x1 열에서 위에서부터 받침(밝은 무채색)이 나오기 전까지. lip 줄부터 아래의 진한 테두리(받침에 물린 앞 테)는 제자리에 두고,
//   그 안쪽 살과 윗 테두리만 내려간다(밑은 앞 테 뒤로 숨고, 위는 비워진다). 뚜껑을 가리는 기준은 원본 색, 찍는 점은 톤 입힌 그림.
const SUNK = new WeakMap(); // 톤 입힌 그림 → Map(열쇠 → 사본)
function sunkPic(raw, img, { x0, x1, lip, by }) {
  if (!HAS_DOM) return null;
  let m = SUNK.get(img);
  if (!m) SUNK.set(img, (m = new Map()));
  const key = `${x0},${x1},${lip},${by}`;
  if (m.has(key)) return m.get(key);
  let out = null;
  try {
    const W = raw.naturalWidth || raw.width, H = raw.naturalHeight || raw.height;
    const read = (im) => { const c = makeCanvas(W, H); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H); return x.getImageData(0, 0, W, H); };
    const R = read(raw).data, src = read(img);
    const sum = (q) => R[q] + R[q + 1] + R[q + 2];
    const dark = (px, py, lim) => R[(py * W + px) * 4 + 3] > 48 && sum((py * W + px) * 4) < lim;
    const base = (px, py) => { const q = (py * W + px) * 4; return R[q + 3] > 200 && sum(q) >= 330 && R[q] - R[q + 2] < 15; }; // 받침: 밝고 붉지 않은 점
    const dst = new ImageData(new Uint8ClampedArray(src.data), W, H);
    for (let px = x0; px <= x1; px++) {
      let end = 0;
      while (end < H && !base(px, end)) end++;
      for (let k = 0; k < 6 && end > 0 && !dark(px, end - 1, 230); k++) end--; // 테두리와 받침 사이 번진 점은 받침 쪽
      for (let py = 0; py < end; py++) {
        if (py >= lip && dark(px, py, 330)) continue; // 앞 테는 제자리
        const q = (py * W + px) * 4, f = ((py - by) * W + px) * 4;
        if (py - by >= 0) for (let c = 0; c < 4; c++) dst.data[q + c] = src.data[f + c];
        else dst.data[q + 3] = 0;
      }
    }
    out = makeCanvas(W, H);
    out.getContext('2d').putImageData(dst, 0, 0);
  } catch { out = null; }
  m.set(key, out);
  return out;
}
// 그림 소품 규칙(회장: "빵이 깨져 보인다" — 도트 그림을 가로·세로 따로 늘이면 칸이 들쭉날쭉해진다). drawPic 이 그리기 직전에 부른다.
//   ① 가로·세로 같은 배율: 바깥에서 g.scale(1 + a, 1 − a) 로 찌그러뜨려 놓았어도 여기서 같은 배율(넓이는 그대로)로 편다 — 밑변(또는 가운데)은 제자리.
//   ② 눌림·늘어남은 stretch(+ = 길쭉) 로만, ±6% · peak(그 일이 일어난 뒤 ms) 0~120 인 동안만. 그 밖에는 0.
//   ③ 뒤집히는 연출(카드·동전·전 뒤집기처럼 한 축이 0 을 지나가는 것)만 turn: true 로 풀어 준다.
//   ④ 크기를 여러 프레임에 걸쳐 조금씩 바꾸면(200ms 넘게) 배율이 계속 어중간해져 가장자리가 일렁인다 → 알림(딱 바꾸거나 120ms 안에 끝낸다).
//      커지는 것이 놀이 자체(풍선)일 때만 grow: true 로 풀어 준다.
/** 지금 변환을 가로·세로 같은 배율(넓이는 그대로)로 편다: 가로 축 방향은 그대로, 세로 축은 그 직각. 기준점 (0, py) 는 제자리. st = 허용된 늘임(+ = 길쭉) */
function evenOut(g, T, py, even, st = 0) {
  const l1 = Math.hypot(T.a, T.b), l2 = Math.hypot(T.c, T.d);
  const u = Math.sqrt(l1 * l2);
  const sg = T.a * T.d - T.b * T.c < 0 ? -1 : 1;
  const ux = T.a / l1, uy = T.b / l1;
  const kx = (even ? u : l1) * (1 - st), ky = (even ? u : l2) * (1 + st);
  const nc = even ? -uy * sg * ky : (T.c / l2) * ky, nd = even ? ux * sg * ky : (T.d / l2) * ky;
  g.setTransform(ux * kx, uy * kx, nc, nd, T.c * py + T.e - nc * py, T.d * py + T.f - nd * py);
}
/** 캐릭터를 그리기 직전: 게임이 바깥에서 g.scale 로 찌그러뜨려 놓았으면(탈것·통째로 출렁이는 묶음) 캐릭터만큼은 같은 배율로 편다. 발(지금 원점)은 제자리. */
function evenChar(g, id) {
  const T = g.getTransform?.();
  if (!T) return;
  const l1 = Math.hypot(T.a, T.b), l2 = Math.hypot(T.c, T.d);
  if (!l1 || !l2) return;
  const skew = (T.a * T.c + T.b * T.d) / (l1 * l2);
  if (Math.abs(l1 / l2 - 1) <= 0.012 && Math.abs(skew) <= 0.012) return;
  if (id) artWarn('char.warp', id, `캐릭터가 바깥 변환(가로 ${l1.toFixed(2)} · 세로 ${l2.toFixed(2)} 배, 기울임 ${skew.toFixed(2)}) 안에서 그려짐 — 눌림은 bean 의 squash 로만`);
  evenOut(g, T, 0, true);
}
const PIC_SIZE = new Map(); // 그림 → { k, at, since } (크기 변화 추적, 개발 알림용)
function picRule(g, key, img, w, h, anchor, stretch, peak, turn, grow) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!g.getTransform || !iw || !ih) return;
  const T = g.getTransform();
  const l1 = Math.hypot(T.a, T.b), l2 = Math.hypot(T.c, T.d);
  if (!l1 || !l2) return;
  const q = l1 / l2; // 바깥 변환의 가로/세로 배율 비
  const skew = (T.a * T.c + T.b * T.d) / (l1 * l2);
  const aspect = (w / iw) / (h / ih); // 그리는 상자와 그림의 비율 차
  if (Math.abs(aspect - 1) > 0.06 && !turn) artWarn('pic.aspect', key, `그림 비율(${iw}×${ih})과 다른 상자 ${Math.round(w)}×${Math.round(h)} 에 그림 — 가로·세로가 ${Math.round(Math.abs(aspect - 1) * 100)}% 다르게 늘어난다`);
  const st = stretch && peak >= 0 && peak < DEFORM.peakMs ? clampTo(stretch, DEFORM.prop) : 0;
  const off = Math.abs(q - 1) > 0.012 || Math.abs(skew) > 0.012;
  if (off && !turn) artWarn('pic.warp', key, `바깥 변환이 가로 ${l1.toFixed(2)} · 세로 ${l2.toFixed(2)} 배(기울임 ${skew.toFixed(2)}) — 그림 소품은 같은 배율로만(눌림은 drawPic 의 stretch + peak)`, { q: +q.toFixed(3) });
  if ((off && !turn) || st) evenOut(g, T, anchor === 'bottom' ? h / 2 : 0, off && !turn, st);
  if (!grow && !turn) { // ④ 크기 변화 추적
    const now = clock();
    const k = +(Math.sqrt(l1 * l2 * (w / iw) * (h / ih)) / (PX_BASE ? Math.hypot(PX_BASE.a, PX_BASE.b) : 1)).toFixed(3);
    let e = PIC_SIZE.get(key);
    if (!e || now < e.at || now - e.at > 120) PIC_SIZE.set(key, (e = { k, at: now, since: now, n: 1 }));
    else if (now - e.at >= 4) { // 4ms 안이면 같은 프레임(진짜 시계는 한 프레임 안에서도 조금씩 흐른다)
      if (e.n === 1 && Math.abs(k - e.k) > 0.004 * e.k) { if (now - e.since > 200) artWarn('pic.tween', key, `크기를 ${Math.round(now - e.since)}ms 넘게 조금씩 바꾸는 중(배율 ${e.k} → ${k}) — 딱 바꾸거나 120ms 안에 끝낸다`); }
      else e.since = now;
      e.k = k; e.at = now; e.n = 1;
    } else e.n++; // 같은 프레임에 같은 그림이 여럿(크기가 다른 여러 개) — 추적하지 않는다
  }
}

// ---------- 손에 쥐기 (도구·소품을 캐릭터가 "쥔" 것처럼) ----------
// 캐릭터 그림은 앞발까지 한 장이라, 도구를 손 근처에 겹쳐 놓기만 하면 떠 보인다. 그래서 언제나 이 순서로 그린다:
//   ① bean(…)  몸   ② 도구 — 손잡이가 handOf(…) 쥔 점을 지나게   ③ gripPaw(…)  그 캐릭터 그림의 쥔 팔(앞발 ~ 팔뚝, 외곽선까지)을 도구 위에 다시 찍기
//   gripPaw 옵션(+ bean 과 같은 옵션): limb: false = 예전처럼 앞발 끝 네모만 · closed: true = 몸에서 떼어 놓는 앞발 조각(잘린 변을 외곽선으로 닫음) · cover = 네모 조각일 때 너비
// 그러면 손잡이가 앞발 "뒤로" 들어가 주먹 위·아래(앞)로 삐져나와 쥔 것처럼 보인다. 앞발 색·모양은 캐릭터 그림 그대로다.
// 한 번에: holdItem(g, x, y, s, beanOpts, (g, hand) => { 도구 그리기 }) — 손잡이 끝을 hand(쥔 점)에 두면 된다.
//
// 앞발 위치표: 자세 그림(256², 오른쪽을 보는 쪽 기준) 좌표 [앞발 끝 x, 앞발 위 y, 앞발 아래 y].
//   grab  = 옆모습, 앞으로 뻗은 팔 끝(자세 그림에서 몸 윤곽 밖으로 튀어나온 줄들의 오른쪽 끝을 재서 적음).
//   reach = 앞모습 두 팔 위, 바라보는 쪽 앞발(왼쪽 앞발을 재서 좌우 대칭으로 옮김. 쥐는 왼쪽이 귀라 눈으로 잼).
//   그림을 다시 뽑으면 이 표도 다시 잰다(쥔 자리가 몇 px 어긋나면 도구가 다시 떠 보인다).
const GRIP = {
  // 2026-12-02 촘촘한 칸(2px) 그림으로 바꾸며 12종 모두 다시 잼(4배 확대 + 자, 쥔 점 = 앞발·발굽·날개 끝·꼬리 끝의 가운데)
  rat: { grab: [197, 194, 213], reach: [207, 182, 206] },
  ox: { grab: [193, 184, 205], reach: [208, 126, 160] },
  tiger: { grab: [189, 178, 197], reach: [217, 126, 158] },
  rabbit: { grab: [199, 180, 203], reach: [200, 154, 181] },
  dragon: { grab: [205, 166, 187], reach: [210, 134, 165] },
  snake: { grab: [211, 172, 219], reach: [210, 152, 174] },
  horse: { grab: [203, 176, 195], reach: [212, 128, 156] },
  sheep: { grab: [219, 164, 187], reach: [217, 128, 152] },
  monkey: { grab: [201, 192, 213], reach: [211, 126, 160] },
  rooster: { grab: [203, 166, 192], reach: [224, 124, 176] },
  dog: { grab: [211, 166, 189], reach: [215, 120, 172] },
  pig: { grab: [193, 176, 197], reach: [206, 140, 163] },
};
const GRIP_ANY = { grab: [194, 174, 196], reach: [212, 138, 160] }; // 표에 없는 캐릭터
const GRIP_IN = { grab: 8, reach: 12 }; // 앞발 끝에서 쥔 점(주먹 가운데)까지 안쪽 거리(그림 px)
// 캐릭터별 예외: 닭의 날개 끝은 납작하고 길어 끝 8칸이면 손잡이를 날개 끝에 '걸친' 듯 헐겁다 → 더 안쪽(날개 깃 가운데)으로
const GRIP_IN_CHAR = { rooster: { grab: 13 } };
// 팔과 몸 사이에 선이 한쪽밖에 없는 캐릭터(팔 조각을 선으로 못 딴다): 앞발 끝에서 이만큼(그림 px)은 선이 없는 쪽을 곧게 이어 팔로 친다
const GRIP_ARM = { pig: { grab: 30 } };
// 앞발 끝이 제 색 발굽인 캐릭터: 팔뚝과 몸 사이에 선이 없어, 팔뚝까지 따면 잘린 변이 크림색 네모로 도구 위에 얹힌다(소 — 군고구마에서 드러남).
// → 발굽만 딴다. 발굽은 색 경계와 외곽선으로 제 윤곽이 닫혀 있다. 도구는 팔뚝 앞·발굽 뒤로 지나간다
const GRIP_HOOF = { ox: { grab: true } };
const GRIP_BACK = { grab: 16, reach: 26 }; // 다시 찍는 앞발 조각 너비(그림 px) — 팔 끝만, 몸통은 안 덮게
// 선택 자세의 앞발:
//   GRIP_AS    = 몸이 다른 자세와 똑같아(얼굴만 다름) 그 자세의 줄을 그대로 쓰는 자세.
//   GRIP_EXTRA = 캐릭터마다 새로 잰 줄 { <id>: { <자세>: [끝 x, 위 y, 아래 y, (안쪽 거리 = 8), (조각 너비 = 16)] } }.
//                코드가 아니라 자료(tools/pose-grips.json → poses.json 의 "@grips")에서 온다 — charsprites.js 가 setGrips() 로 넣는다.
//   줄이 없는 선택 자세는 쥔 점이 어림값이고 앞발을 덮지 않는다(그림은 그대로 나온다).
const GRIP_AS = { grabHappy: 'grab', grabSad: 'grab' };
let GRIP_EXTRA = {};
export function setGrips(data) {
  GRIP_EXTRA = data && typeof data === 'object' ? data : {};
}

// 지금 그려질 자세 그림 + 그 자세의 앞발 [끝, 위, 아래] (side 'back' = 반대쪽 손: 앞모습 자세에서만 좌우 대칭)
function gripOf(x, y, s, { color = PAL.me, mood = 'happy', flip = false, squash = 0, pose, lean = 0, peak = -1, side = 'front', cover = 0, limb = true, closed = false }) {
  const set = spriteFor(color);
  const f = set && spriteFrame(set, x, y, s, { mood, flip, squash, pose, lean, peak }, true);
  if (!f?.posed) return null;
  const extra = GRIP_EXTRA[set.id]?.[f.key];
  const key = GRIP_AS[f.key] ?? f.key; // 앞발 줄을 빌려 쓰는 자세
  if (!extra && !GRIP_IN[key]) return null;
  let [tip, top, bot, inset = GRIP_IN_CHAR[set.id]?.[key] ?? GRIP_IN[key] ?? 8, width = GRIP_BACK[key] ?? 16] = extra ?? (GRIP[set.id] ?? GRIP_ANY)[key];
  if (cover) width = Math.max(width, cover); // 도구 꽁지가 팔 위에 얹혀 보이지 않게 앞발 조각을 더 길게 덮는다(그림 px)
  const back = side === 'back' && key === 'reach';
  if (back) tip = 255 - tip;
  return { f, tip, top, bot, key, dir: back ? -1 : 1, inset, width, mode: closed ? 'closed' : limb ? 'limb' : 'tip', arm: extra ? 0 : GRIP_ARM[set.id]?.[key] ?? 0, hoof: !extra && !closed && !!GRIP_HOOF[set.id]?.[key] };
}

/**
 * bean() 캐릭터가 도구를 쥔 점(주먹 가운데). 도구 손잡이가 이 점을 지나게 그리고, 그 뒤에 gripPaw()로 앞발을 덮는다.
 * 옵션은 bean()에 준 것과 같게 { color, mood, flip, squash, pose } + side: 'front'(바라보는 쪽 손, 기본) | 'back'.
 * 쥐는 자세는 pose: 'grab'(옆모습 한 손 앞으로) 또는 'reach'(두 손 위로). 캐릭터 그림별로 잰 앞발 위치를 쓴다.
 * 그림이 없거나(노드 검사) 다른 자세면 예전 어림값(몸 옆 팔 끝).
 */
export function handOf(x, y, s = 1, opts = {}) {
  [x, y, s] = placedChar(opts.color ?? PAL.me, x, y, s);
  const gp = gripOf(x, y, s, opts);
  if (gp) return framePoint(gp.f, x, y, gp.tip - gp.dir * gp.inset, (gp.top + gp.bot) / 2);
  const { flip = false, side = 'front' } = opts;
  const pose = basePose(opts.pose); // 선택 자세는 그 대신 자세의 어림값(그림이 없을 때 = 대신 자세로 그려질 때)
  const dir = (flip ? -1 : 1) * (side === 'front' ? 1 : -1);
  if (pose === 'reach') return { x: x + dir * 44 * s, y: y - 64 * s };
  return { x: x + dir * 36 * s, y: y - 44 * s };
}

/**
 * 쥔 앞발을 도구 위에 다시 그린다(도구를 그린 "다음"에 부른다). 옵션은 handOf()와 같다.
 * 자세 그림이 있으면 그 그림의 앞발 조각을 같은 자리·같은 변형으로 한 번 더 찍는다(색·외곽선이 몸과 똑같다).
 * 그림이 없으면(콩 도형) 콩 색 도트 주먹.
 */
export function gripPaw(g, x, y, s = 1, opts = {}) {
  const raw = [x, y, s];
  [x, y, s] = placedChar(opts.color ?? PAL.me, x, y, s);
  const gp = gripOf(x, y, s, opts);
  if (globalThis.__gripRec) { // 검사 도구(tools/grip-audit.mjs): 쥔 점의 화면 자리와 덮었는지를 적는다
    const h = handOf(...raw, opts);
    globalThis.__gripRec(g, h, { who: (opts.color ?? PAL.me) === PAL.me ? 'me' : opts.color === PAL.opp ? 'opp' : 'x', pose: gp?.key ?? opts.pose ?? '', covered: !!gp });
  }
  if (!gp) {
    if (spriteFor(opts.color ?? PAL.me)) return; // 그림은 있는데 쥐는 자세가 아님 — 덮지 않는다
    const h = handOf(...raw, opts);
    pxDisc(g, h.x, h.y, Math.max(4, Math.round(6 * s)), opts.color ?? PAL.me);
    return;
  }
  const { f } = gp;
  const k = f.h / POSE_BODY;
  const img = toned(f.img, CHAR_TONE);
  const size = (f.h * 256) / POSE_BODY;
  const piece = gp.mode === 'tip' ? null : limbPiece(f.img, img, gp);
  g.save();
  g.translate(x, y + f.dy);
  evenChar(g, null);
  g.rotate(f.rot);
  g.scale(f.sx, f.sy);
  if (piece) drawCrisp(g, piece, -size / 2, (-size * POSE_FEET) / 256, size, size);
  else {
    // 팔 모양을 못 딴 그림(팔과 몸 사이에 선이 없는 캐릭터·노드 검사): 예전처럼 앞발 끝 네모 조각
    const x0 = gp.dir > 0 ? gp.tip - gp.width : gp.tip - 1;
    const x1 = gp.dir > 0 ? gp.tip + 1 : gp.tip + gp.width;
    g.beginPath();
    g.rect((x0 - 128) * k, (gp.top - 1 - POSE_FEET) * k, (x1 - x0 + 1) * k, (gp.bot - gp.top + 3) * k);
    g.clip();
    drawCrisp(g, img, -size / 2, (-size * POSE_FEET) / 256, size, size);
  }
  g.restore();
}

// ---------- 쥔 팔 조각: 네모로 자르지 않고 "팔 모양 그대로" ----------
// 회장: "오브젝트가 손하고 합쳐졌을 때 깨지는 것들이 있어". 예전엔 앞발 끝 16px 네모만 도구 위에 다시 찍었다 → 도구가 팔뚝을 덮는 자리에서는
// 네모의 안쪽 변이 외곽선 없이 뚝 잘린 채 드러나 앞발이 "도구에 박힌 조각"으로 보였다(고구마·망원경·낚싯대·사진기).
// → 앞발에서 시작해 외곽선(진한 선)에 막힐 때까지 같은 팔 안을 채워 나가 팔 한 덩이(외곽선 포함)를 딴다. 도구는 팔 전체의 뒤로 간다.
//   팔과 몸 사이에 선이 없어 채움이 몸으로 새는 그림은 ① 위·아래 외곽선을 따라가며 딴 조각 ② 그것도 안 되면 예전 네모.
const LIMB_REACH = 44; // 앞발 끝에서 몸 쪽으로 따라가는 한도(그림 px)
const LIMB_PAD = 10; // 앞발 위·아래로 이만큼 넘게 번지면 "몸으로 샜다"
const LIMB_MASK = new WeakMap(); // 자세 그림 → Map(열쇠 → 가림판 캔버스 | null)
const LIMB_CUT = new WeakMap(); // 톤 입힌 그림 → Map(열쇠 → 팔 조각 캔버스)
function limbMask(img, { tip, top, bot, dir, width, mode, arm = 0, hoof = false }) {
  if (!HAS_DOM) return null;
  let m = LIMB_MASK.get(img);
  if (!m) LIMB_MASK.set(img, (m = new Map()));
  const key = `${tip},${top},${bot},${dir},${width},${mode},${arm},${hoof}`;
  if (m.has(key)) return m.get(key);
  let out = null;
  try {
    const S = 256;
    const c = makeCanvas(S, S);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, S, S);
    const d = x.getImageData(0, 0, S, S).data;
    const solid = (px, py) => px >= 0 && py >= 0 && px < S && py < S && d[(py * S + px) * 4 + 3] > 48;
    const ink = (px, py) => solid(px, py) && d[(py * S + px) * 4] + d[(py * S + px) * 4 + 1] + d[(py * S + px) * 4 + 2] < 230;
    const X = (i) => tip - dir * i; // 앞발 끝에서 몸 쪽으로 i 칸
    const reach = Math.max(LIMB_REACH, width);
    const on = new Uint8Array(S * S);
    // ① 채우기: 앞발 조각 안의 살(선이 아닌 점)에서 시작, 선에 막힐 때까지
    const y0 = top - 1 - LIMB_PAD, y1 = bot + 1 + LIMB_PAD;
    const stack = [];
    for (let i = 0; i < 16; i++) for (let py = top; py <= bot; py++) stack.push(X(i), py);
    let leak = mode === 'closed', n = 0;
    while (stack.length && !leak) {
      const py = stack.pop(), px = stack.pop();
      const i = (tip - px) * dir;
      if (i < -1 || i > reach || py < y0 || py > y1 || !solid(px, py) || ink(px, py) || on[py * S + px]) continue;
      if (py === y0 || py === y1) { leak = true; break; }
      on[py * S + px] = 1;
      n++;
      stack.push(px + 1, py, px - 1, py, px, py + 1, px, py - 1);
    }
    if (mode === 'closed') {
      // 몸에서 떼어 따로 놓는 앞발(병뚜껑 위): 앞발 끝 네모 조각 + 잘린 변을 외곽선으로 닫는다(안 닫으면 색 판자처럼 보인다). 닫는 선 = 2
      on.fill(0);
      n = 0;
      const inRect = (px, py) => { const i = (tip - px) * dir; return i >= -1 && i < width && py >= top - 1 && py <= bot + 1; };
      for (let py = top - 1; py <= bot + 1; py++) for (let i = -1; i < width; i++) if (solid(X(i), py)) { on[py * S + X(i)] = 1; n++; }
      for (let py = top - 1; py <= bot + 1; py++) for (let i = -1; i < width; i++) {
        const px = X(i);
        if (!on[py * S + px] || ink(px, py)) continue;
        let cut = false;
        for (let a = 1; a <= 2 && !cut; a++) for (const [ex, ey] of [[a, 0], [-a, 0], [0, a], [0, -a]]) if (!inRect(px + ex, py + ey) && solid(px + ex, py + ey)) { cut = true; break; }
        if (cut) on[py * S + px] = 2;
      }
      // 두 잘린 변이 만나는 모서리는 한 칸(2px) 깎아 둥글린다
      for (const cy of [top - 1, bot]) for (const ci of [-1, width - 2]) {
        const a = X(ci), b = X(ci + 1);
        if ([a, b].every((px) => [cy, cy + 1].every((py) => on[py * S + px] === 2))) for (const px of [a, b]) for (const py of [cy, cy + 1]) on[py * S + px] = 0;
      }
    } else if (hoof) {
      // 발굽만: 쥔 점(발굽 가운데)과 같은 색인 살을 채우고, 그 둘레 외곽선(선 굵기 4px)까지
      on.fill(0);
      n = 0;
      const at = (px, py) => (py * S + px) * 4;
      const sx = X(GRIP_IN.grab), sy = Math.round((top + bot) / 2), r0 = at(sx, sy);
      const same = (px, py) => solid(px, py) && !ink(px, py) && Math.abs(d[at(px, py)] - d[r0]) + Math.abs(d[at(px, py) + 1] - d[r0 + 1]) + Math.abs(d[at(px, py) + 2] - d[r0 + 2]) < 60;
      const st = [sx, sy];
      while (st.length) {
        const py = st.pop(), px = st.pop();
        const i = (tip - px) * dir;
        if (i < -1 || i > reach || py < y0 || py > y1 || on[py * S + px] || !same(px, py)) continue;
        on[py * S + px] = 1;
        n++;
        st.push(px + 1, py, px - 1, py, px, py + 1, px, py - 1);
      }
      for (let r = 0; r < 4 && n; r++) {
        const add = [];
        for (let py = 1; py < S - 1; py++) for (let px = 1; px < S - 1; px++) {
          if (on[py * S + px] || !ink(px, py)) continue;
          if (on[py * S + px + 1] || on[py * S + px - 1] || on[(py + 1) * S + px] || on[(py - 1) * S + px]) add.push(py * S + px);
        }
        for (const q of add) on[q] = 1;
      }
    } else if (leak || !n) {
      // ② 따라가기: 위·아래 외곽선을 한 줄씩 따라 몸 쪽으로. 한쪽이라도 선이 끊기거나 세로 벽(겨드랑이)이면 거기까지
      on.fill(0);
      let T = top - 1, B = bot + 1, gap = 0, far = 16;
      const rows = [];
      for (let i = -1; i < 16; i++) rows[i + 1] = [T, B];
      const follow = (px, v, sgn, wide) => {
        let best = null;
        for (let dd = 0; dd < (wide ? 7 : 3) && best === null; dd++) best = ink(px, v - dd) ? v - dd : ink(px, v + dd) ? v + dd : null;
        if (best === null) return null;
        let k = 0;
        while (ink(px, best + sgn) && k < 4) { best += sgn; k++; }
        return ink(px, best + sgn) ? null : best;
      };
      for (let i = 16; i <= (arm || reach); i++) {
        const px = X(i);
        const T2 = follow(px, T, -1, i === 16), B2 = follow(px, B, 1, i === 16);
        const t = T2 ?? T, b = B2 ?? B;
        let s = 0, k = 0;
        for (let py = t; py <= b; py++) if (solid(px, py)) s++;
        if (s < (b - t + 1) * 0.6) break;
        for (let py = t + 3; py < b - 2; py++) if (ink(px, py)) k++;
        const wall = k / Math.max(1, b - 5 - t) > 0.7;
        if ((T2 === null || B2 === null) && !wall && !arm) { if (++gap > 2) break; rows[i + 1] = [T, B]; continue; }
        gap = 0; T = t; B = b; far = i;
        rows[i + 1] = [T, B];
        if (wall && !arm) break;
      }
      if (far > 16) {
        for (let i = -1; i <= far; i++) { const [t, b] = rows[i + 1]; for (let py = t; py <= b; py++) if (solid(X(i), py)) on[py * S + X(i)] = 1; }
        n = 1;
      } else n = 0;
    } else {
      // 채운 살을 둘러싼 외곽선(2px)까지
      for (let r = 0; r < 2; r++) {
        const add = [];
        for (let py = 1; py < S - 1; py++) for (let px = 1; px < S - 1; px++) {
          if (on[py * S + px] || !ink(px, py)) continue;
          let near = false;
          for (let a = -1; a <= 1 && !near; a++) for (let b = -1; b <= 1; b++) if (on[(py + a) * S + px + b]) { near = true; break; }
          if (near) add.push(py * S + px);
        }
        for (const q of add) on[q] = 1;
      }
    }
    if (n) {
      out = makeCanvas(S, S);
      const o = out.getContext('2d');
      const im = o.createImageData(S, S);
      for (let q = 0; q < S * S; q++) if (on[q]) { im.data[q * 4 + 3] = 255; if (on[q] === 2) im.data[q * 4] = 255; } // 빨강 = 닫는 선
      o.putImageData(im, 0, 0);
    }
  } catch {}
  m.set(key, out);
  return out;
}
function limbPiece(raw, timg, gp) {
  const mask = limbMask(raw, gp);
  if (!mask) return null;
  let m = LIMB_CUT.get(timg);
  if (!m) LIMB_CUT.set(timg, (m = new Map()));
  let c = m.get(mask);
  if (!c) {
    c = makeCanvas(256, 256);
    const x = c.getContext('2d');
    x.drawImage(timg, 0, 0, 256, 256);
    x.globalCompositeOperation = 'destination-in';
    x.drawImage(mask, 0, 0);
    if (gp.mode === 'closed') {
      // 닫는 선(가림판의 빨간 점)을 외곽선 색으로 칠한다
      const line = makeCanvas(256, 256);
      const l = line.getContext('2d');
      l.drawImage(mask, 0, 0);
      l.globalCompositeOperation = 'source-in';
      l.fillStyle = INK;
      l.fillRect(0, 0, 256, 256);
      const md = mask.getContext('2d').getImageData(0, 0, 256, 256).data;
      const cut = l.getImageData(0, 0, 256, 256);
      for (let q = 0; q < 256 * 256; q++) if (!md[q * 4]) cut.data[q * 4 + 3] = 0;
      l.putImageData(cut, 0, 0);
      x.globalCompositeOperation = 'source-over';
      x.drawImage(line, 0, 0);
    }
    m.set(mask, c);
  }
  return c;
}

// ---------- 쥐는 도구 그림 (각도별 24장 띠) ----------
// 도트 그림은 아무 각도로 돌리면 칸이 깨진다 → 도구는 15° 마다 그 각도로 처음부터 찍은 24장을 한 줄로 이은 그림이다(art/src/pixtool.py).
// 한 장 = 정사각형, 쥔 점 = 한가운데, 한 칸 = 캐릭터 그림의 한 칸(2px). charK() 배율로 그리면 화면에서 캐릭터와 칸 크기가 같다.
// 순서: bean(…) → drawTool(…, handOf(…)) → gripPaw(…)   (손잡이가 쥔 앞발 뒤로 지나간다)
const TOOL_N = 24;
const TOOL_CUT = new WeakMap(); // 톤 입힌 띠 → 한 장씩 자른 캔버스 + 보이는 상자
function toolFrame(strip, i) {
  let list = TOOL_CUT.get(strip);
  if (!list) TOOL_CUT.set(strip, (list = []));
  if (list[i] !== undefined) return list[i];
  const S = strip.naturalHeight || strip.height;
  const c = makeCanvas(S, S);
  if (!c) return (list[i] = null);
  const x = c.getContext('2d');
  x.drawImage(strip, i * S, 0, S, S, 0, 0, S, S);
  let box = [0, 0, S, S];
  try {
    const d = x.getImageData(0, 0, S, S).data;
    let x0 = S, y0 = S, x1 = -1, y1 = -1;
    for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) if (d[(yy * S + xx) * 4 + 3] > 48) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    if (x1 >= 0) box = [x0, y0, x1 + 1, y1 + 1];
  } catch {}
  return (list[i] = { c, S, box });
}
/** 캐릭터 그림 1px 이 화면에서 몇 px 인가(bean 크기 s, 장면 맞춤 배율 포함) — 쥐는 도구를 같은 칸 크기로 그릴 때 쓴다. */
export function charK(s = 1, color = PAL.me) {
  return (108 * placedChar(color, 0, 0, s)[2]) / POSE_BODY;
}
/**
 * 쥐는 도구를 그린다. key = '<게임>/<그림>'(24장 띠), ang = 쥔 점 → 도구 머리 방향(라디안, 오른쪽을 보는 캐릭터 기준: 0 = 앞, −π/2 = 위),
 * (x, y) = 쥔 점(handOf), k = charK(s). flip = 왼쪽을 보는 캐릭터. 가장 가까운 15° 그림으로 그린다. 그렸으면 true.
 */
export function drawTool(g, key, ang, x, y, k = 1, { flip = false } = {}) {
  const img = pic(key);
  if (!img) return false;
  const step = (2 * Math.PI) / TOOL_N;
  const i = ((Math.round(ang / step) % TOOL_N) + TOOL_N) % TOOL_N;
  const f = toolFrame(toned(img, CHAR_TONE), i);
  if (!f) return false;
  const w = f.S * k;
  g.save();
  g.translate(x, y);
  if (flip) g.scale(-1, 1);
  const [x0, y0, x1, y1] = f.box;
  globalThis.__sceneRec?.('tag', g, { name: key.slice(key.indexOf('/') + 1), x: ((x0 + x1) / 2 - f.S / 2) * k, y: (y1 - f.S / 2) * k, w: (x1 - x0) * k, h: (y1 - y0) * k });
  const T = g.getTransform?.();
  if (T) {
    const l1 = Math.hypot(T.a, T.b), l2 = Math.hypot(T.c, T.d);
    if (l1 && l2 && (Math.abs(l1 / l2 - 1) > 0.012 || Math.abs(T.a * T.c + T.b * T.d) / (l1 * l2) > 0.012)) {
      artWarn('pic.warp', key, `쥐는 도구가 바깥 변환(가로 ${l1.toFixed(2)} · 세로 ${l2.toFixed(2)} 배) 안에서 그려짐 — 같은 배율로만`);
      evenOut(g, T, 0, true);
    }
  }
  drawCrisp(g, f.c, -w / 2, -w / 2, w, w);
  g.restore();
  return true;
}
/** drawTool 의 도구 위 한 점(도구 좌표: u = 머리 쪽, v = 휘두르는 쪽, 단위 = 칸)의 화면 좌표 */
export function toolPoint(ang, x, y, k, u, v, flip = false) {
  ang = Math.round(ang / ((2 * Math.PI) / TOOL_N)) * ((2 * Math.PI) / TOOL_N); // 그림과 같은 15° 단위
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: x + (flip ? -1 : 1) * (u * c - v * s) * 2 * k, y: y + (u * s + v * c) * 2 * k };
}

// ---------- 결과 순간: 도구를 쥔 채 반응 ----------
// 결과가 나오자마자 앞모습으로 바꾸면 도구가 손에서 사라지고, grab 그대로 두면 표정이 없다.
// → 처음 HELD_MS 동안은 도구를 쥔 그대로 얼굴만 바꾼다(heldFace), 그 뒤에 게임마다 하던 마무리(만세·도구 내려놓기).
// 게임 정의에 poses: HELD_POSES 를 적어야 그 그림을 판 시작 전에 받는다. 판정과 무관한 그리기 전용.
export const HELD_MS = 900;
export const HELD_POSES = ['grabHappy', 'grabSad'];
/** 쥔 채 반응하는 자세 이름: 성공 = 웃음, 실패 = 울상 (그림이 없는 캐릭터는 grab 그대로) */
export const heldFace = (success) => (success ? 'grabHappy' : 'grabSad');
/** 결과가 난 뒤 흐른 시간을 재는 그리기 전용 시계: const since = doneClock(game) → draw 에서 since(t) (아직 안 끝났으면 -1). */
export function doneClock(game) {
  let at = null;
  return (t) => {
    if (!game.done) return -1;
    at ??= t;
    return Math.max(0, t - at);
  };
}

// 자세 그림에서 실제로 보이는 맨 윗줄(그림 y) — 모자·귀·왕관까지. 한 번 재서 기억한다.
const VIS_TOP = new WeakMap();
function visTop(img) {
  let v = VIS_TOP.get(img);
  if (v !== undefined) return v;
  v = 60;
  try {
    const c = makeCanvas(256, 256);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 256, 256);
    const d = x.getImageData(0, 0, 256, 256).data;
    scan: for (let yy = 0; yy < 256; yy++) for (let xx = 0; xx < 256; xx++) if (d[(yy * 256 + xx) * 4 + 3] > 48) { v = yy; break scan; }
  } catch {}
  VIS_TOP.set(img, v);
  return v;
}
/** bean() 캐릭터의 보이는 맨 위(모자·귀·왕관 끝)의 화면 y. 옵션은 bean() 과 같게. 뛰어오른 캐릭터가 위쪽 UI 에 닿는지 볼 때 쓴다(그리기 전용). */
export function headTop(x, y, s = 1, opts = {}) {
  [x, y, s] = placedChar(opts.color ?? PAL.me, x, y, s);
  const set = spriteFor(opts.color ?? PAL.me);
  const f = set && spriteFrame(set, x, y, s, opts, true);
  if (!f?.posed) return y - 108 * s * (1 - softLimit(opts.squash ?? 0, squashLimit(opts.peak)));
  return framePoint(f, x, y, 128, visTop(f.img)).y;
}

/** 지금 bean() 이 실제로 그릴 자세 그림 이름('grabHappy'·'grab'·'idle'…). 그림이 없으면(노드 검사·콩 도형) null. 옵션은 bean() 과 같게. */
export function poseShown({ color = PAL.me, mood = 'happy', flip = false, squash = 0, pose } = {}) {
  const set = spriteFor(color);
  const f = set && spriteFrame(set, 0, 0, 1, { mood, flip, squash, pose }, true);
  return f?.posed ? f.key : null;
}

/** 선택 자세 그림이 이 캐릭터에 실제로 있는가(받아 둔 그림 기준 — 노드 검사·받기 전에는 false). 그리기 전용: 없으면 게임이 예전 연출을 그대로 쓴다. */
export const hasPose = (pose, color = PAL.me) => poseShown({ color, pose }) === pose;
/** strike(주먹을 치켜든 자세) 그림이 있고 그 주먹이 바라보는 쪽에 있는가. 원숭이·뱀은 뒤쪽 손(꼬리)을 들어 도구가 등 뒤로 간다 → 앞에서 내리치는 연출에는 안 쓴다. */
export function strikeFront(color = PAL.me) {
  const row = GRIP_EXTRA[spriteFor(color)?.id]?.strike;
  return hasPose('strike', color) && !!row && row[0] > 128;
}

/**
 * 도구를 쥐여 준다: draw(g, hand)로 도구를 그리고(손잡이를 hand 에), 앞발을 그 위에 덮는다. 쥔 점을 돌려준다.
 * opts 는 bean()에 준 것과 같게(+ side). bean() 을 먼저 그린 뒤 부른다.
 */
export function holdItem(g, x, y, s, opts, draw) {
  const hand = handOf(x, y, s, opts);
  draw(g, hand);
  gripPaw(g, x, y, s, opts);
  return hand;
}

// =====================================================================
// 도트 UI 부품 (게임 장면용) — client/pixel.js 와 같은 화풍: 진갈색 1칸 외곽선 + 2단 계단 모서리 + 밝은 윗줄/그늘 아랫줄.
// 모든 좌표는 논리 px(360×640), u = 도트 한 칸(기본 2). 부품은 fillRect·스프라이트만 쓴다(부드러운 벡터 없음).
// 글씨는 ptext(도트 글씨). 반환값은 대개 "윗면" 상자 { x, y, w, h, cx, cy } — 그 위에 글씨·아이콘을 놓을 때 쓴다.
// 사용 예·규칙: docs/MINIGAME_GUIDE.md "도트 UI 부품"
// =====================================================================
const snap = (v, u) => Math.round(v / u) * u;
const COLOR_SET = {
  peach: [UI.peach, UI.peachLight, UI.peachShade, UI.peachDeep],
  mint: [UI.mint, UI.mintLight, UI.mintShade, UI.mintDeep],
  rose: [UI.rose, UI.roseLight, UI.roseShade, UI.roseDeep],
  lilac: [UI.lilac, UI.lilacLight, UI.lilacShade, UI.lilacDeep],
  sky: [UI.sky, UI.skyLight, UI.skyShade, UI.skyDeep],
  butter: [UI.butter, UI.butterLight, UI.butterShade, UI.butterDeep],
  cream: [UI.cream, UI.creamLight, UI.creamShade, UI.creamDeep],
  gray: [UI.gray, UI.grayLight, UI.grayShade, UI.grayDeep],
  night: [UI.night, UI.nightLight, '#2e2240', '#2e2240'],
  wood: ['#c98d5a', '#e2ae7a', '#a86d40', '#7a4a26'],
  stone: ['#c9cdd6', '#e4e7ee', '#9097a6', '#6d7383'],
};
/** 색 이름(peach·mint·rose·lilac·sky·butter·cream·gray·night·wood·stone) 또는 '#hex' → [면, 밝은 줄, 그늘, 두께] */
export const pxColors = (c) => COLOR_SET[c] ?? [c, c, c, c];

// 계단 모서리 사각형 채우기. r = 모서리 계단 수(0·1·2).
function stepRect(g, x, y, w, h, c, u, r) {
  if (w <= 0 || h <= 0) return;
  g.fillStyle = c;
  if (r >= 2 && h >= 4 * u && w >= 4 * u) {
    g.fillRect(x + 2 * u, y, w - 4 * u, u);
    g.fillRect(x + u, y + u, w - 2 * u, u);
    g.fillRect(x, y + 2 * u, w, h - 4 * u);
    g.fillRect(x + u, y + h - 2 * u, w - 2 * u, u);
    g.fillRect(x + 2 * u, y + h - u, w - 4 * u, u);
  } else if (r >= 1 && h >= 2 * u && w >= 2 * u) {
    g.fillRect(x + u, y, w - 2 * u, u);
    g.fillRect(x, y + u, w, h - 2 * u);
    g.fillRect(x + u, y + h - u, w - 2 * u, u);
  } else g.fillRect(x, y, w, h);
}

/**
 * 도트 창틀(아무 색). 9-slice 그림(nine) 대신 사각형으로 바로 그려 색을 자유롭게 쓴다.
 *   color   pxColors 이름 또는 { face, light, shade, deep } 직접
 *   depth   아래 두께(칸) — 누르는 것·두꺼운 판자는 2
 *   ink     외곽선 색(null = 외곽선 없음)
 * 반환: 윗면 상자 { x, y, w, h, cx, cy }
 */
export function pxFrame(g, x, y, w, h, { color = 'cream', depth = 0, ink = INK, u = 2, light = true } = {}) {
  const [face, li, shade, deep] = typeof color === 'string' ? pxColors(color) : [color.face, color.light ?? color.face, color.shade ?? color.face, color.deep ?? color.shade ?? color.face];
  x = snap(x, u); y = snap(y, u);
  w = Math.max(4 * u, snap(w, u)); h = Math.max(4 * u, snap(h, u));
  const d = depth * u;
  const fh = h - d;
  const e = ink ? u : 0;
  if (ink) stepRect(g, x, y, w, h, ink, u, 2);
  if (d > u) {
    g.fillStyle = deep;
    if (d > 2 * u) g.fillRect(x + u, y + fh, w - 2 * u, d - 2 * u);
    g.fillRect(x + 2 * u, y + h - 2 * u, w - 4 * u, u);
  }
  stepRect(g, x + e, y + e, w - 2 * e, fh - 2 * e, face, u, ink ? 1 : 2);
  if (light && fh - 2 * e >= 4 * u) {
    g.fillStyle = li;
    g.fillRect(x + e + u, y + e, w - 2 * e - 2 * u, u);
    g.fillStyle = shade;
    g.fillRect(x + e + u, y + fh - e - u, w - 2 * e - 2 * u, u);
  }
  const f = { x: x + e, y: y + e, w: w - 2 * e, h: fh - 2 * e };
  f.cx = f.x + f.w / 2;
  f.cy = f.y + f.h / 2;
  globalThis.__uiqaNine?.(g, 'pxFrame', x, y, w, h, f);
  return f;
}

// 계단 타원의 줄들(도트 격자 u). 가운데를 격자에 맞춘다.
function ovalRows(g, cx, cy, rx, ry, u) {
  const n = Math.max(1, Math.round(ry / u));
  const x0 = snap(cx, u);
  const y0 = snap(cy, u);
  for (let j = -n; j < n; j++) {
    const t = (j + 0.5) / n;
    const hw = Math.round((rx / u) * Math.sqrt(Math.max(0, 1 - t * t))) * u;
    if (hw > 0) g.fillRect(x0 - hw, y0 + j * u, hw * 2, u);
  }
}
/**
 * 도트 타원(계단 모서리) — 낚시찌·공·구멍·그림자처럼 둥근 것. ink 가 있으면 1칸 외곽선.
 * light: 왼쪽 위 하이라이트 색(선택).
 */
export function pxOval(g, cx, cy, rx, ry, fill, { ink = INK, u = 2, light = null } = {}) {
  if (rx <= 0 || ry <= 0) return;
  if (ink) {
    g.fillStyle = ink;
    ovalRows(g, cx, cy, rx, ry, u);
  }
  const e = ink ? u : 0;
  if (fill && rx > e && ry > e) {
    g.fillStyle = fill;
    ovalRows(g, cx, cy, rx - e, ry - e, u);
  }
  if (light && rx >= 4 * u && ry >= 4 * u) {
    g.fillStyle = light;
    g.fillRect(snap(cx - rx * 0.45, u), snap(cy - ry * 0.55, u), u * 2, u);
    g.fillRect(snap(cx - rx * 0.6, u), snap(cy - ry * 0.55, u) + u, u, u);
  }
}
/** 도트 원 = pxOval(r, r) */
export function pxDisc(g, cx, cy, r, fill, opts) {
  pxOval(g, cx, cy, r, r, fill, opts);
}
/** 도트 직선(네모 점) — 줄·낚싯줄·광선. thick = 칸 수 */
export function pxLine(g, x1, y1, x2, y2, color = INK, thick = 1, u = 2) {
  g.fillStyle = color;
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / u));
  const s = u * thick;
  for (let i = 0; i <= n; i++) {
    const x = snap(x1 + ((x2 - x1) * i) / n, u);
    const y = snap(y1 + ((y2 - y1) * i) / n, u);
    g.fillRect(x - s / 2, y - s / 2, s, s);
  }
}

/**
 * 도트 게이지(진행 막대). k = 0..1. 가로(기본) 또는 세로(vertical: 아래에서 위로 참).
 *   color  pxColors 이름(peach·mint·rose·butter·sky·lilac) 또는 '#hex'
 */
export function pxGauge(g, x, y, w, h, k, { color = 'peach', vertical = false, u = 2 } = {}) {
  const [face, light] = pxColors(color);
  k = Math.max(0, Math.min(1, k || 0));
  if (!HAS_DOM) return;
  if (!vertical) return pgauge(g, x, y, w, h, k, face, light, u);
  nine(g, 'gauge', x, y, w, h, u);
  const inner = 2 * u;
  const ih = h - inner * 2;
  const fh = Math.round((ih * k) / u) * u;
  if (fh <= 0) return;
  const top = y + h - inner - fh;
  g.fillStyle = face;
  g.fillRect(x + inner, top, w - inner * 2, fh);
  g.fillStyle = light;
  g.fillRect(x + inner, top, w - inner * 2, u);
  g.fillStyle = 'rgba(58,29,38,0.25)';
  g.fillRect(x + w - inner - u, top, u, fh);
}

// 여러 줄 글씨를 상자 가운데에
function centerLines(g, f, text, { size, bold, color, outline, shadow, gap = 4 }) {
  const lines = String(text).split('\n');
  const lh = pxSize(size) + gap;
  lines.forEach((l, i) => ptext(g, l, f.cx, f.cy + (i - (lines.length - 1) / 2) * lh, { size, bold, color, outline, shadow, maxW: f.w - 8 }));
}

/**
 * 말풍선: 크림 창틀 + 계단 꼬리. tail = 'down' | 'up' | 'left' | 'right' | null, at = 꼬리 위치(가로 꼬리면 x, 세로면 y).
 * 글씨는 가운데(줄바꿈 \n 가능). 반환: 윗면 상자.
 */
export function pxBubble(g, x, y, w, h, text = '', { tail = 'down', at, size = 12, bold = true, color = INK, fill = 'cream', u = 2, fit = true } = {}) {
  if (fit) ({ x, y, w, h } = fitBox(x, y, w, h, text, size, { ex: u, et: u, eb: u, keepY: tail === 'down' }));
  const f = pxFrame(g, x, y, w, h, { color: fill, u });
  const [face] = pxColors(fill);
  x = snap(x, u); y = snap(y, u); w = Math.max(4 * u, snap(w, u)); h = Math.max(4 * u, snap(h, u));
  const row = (cx, yy, n, c) => { g.fillStyle = c; g.fillRect(cx - n * u, yy, n * 2 * u, u); };
  const col = (xx, cy, n, c) => { g.fillStyle = c; g.fillRect(xx, cy - n * u, u, n * 2 * u); };
  if (tail === 'down' || tail === 'up') {
    const t = snap(Math.max(x + 6 * u, Math.min(x + w - 6 * u, at ?? x + w / 2)), u);
    const dir = tail === 'down' ? 1 : -1;
    const y0 = tail === 'down' ? y + h - u : y;
    for (let i = 0; i < 4; i++) {
      row(t, y0 + dir * i * u, 4 - i, INK);
      if (i < 3) row(t, y0 + dir * i * u, 3 - i, face);
    }
  } else if (tail === 'left' || tail === 'right') {
    const t = snap(Math.max(y + 6 * u, Math.min(y + h - 6 * u, at ?? y + h / 2)), u);
    const dir = tail === 'right' ? 1 : -1;
    const x0 = tail === 'right' ? x + w - u : x;
    for (let i = 0; i < 4; i++) {
      col(x0 + dir * i * u, t, 4 - i, INK);
      if (i < 3) col(x0 + dir * i * u, t, 3 - i, face);
    }
  }
  if (text !== '' && text != null) centerLines(g, f, text, { size, bold, color });
  return f;
}

/**
 * 팻말·명판: 두께 있는 판자(기본 나무색) + 가운데 글씨. post = 다리 길이(px, 0이면 없음) — 판 아래 가운데에 기둥 하나.
 * kind: 'wood'(크림 글씨+외곽선) | 'cream'·'butter'·'mint'… (잉크 글씨) | 'night'(크림 글씨)
 */
export function pxSign(g, x, y, w, h, text = '', { kind = 'wood', size = 24, post = 0, u = 2, color, fit = true } = {}) {
  if (fit) ({ x, y, w, h } = fitBox(x, y, w, h, text, size, { ex: u, et: u, eb: 3 * u, keepY: post > 0 }));
  if (post > 0) pxFrame(g, x + w / 2 - 3 * u, y + h - 2 * u, 6 * u, post + 2 * u, { color: kind === 'wood' ? 'wood' : 'wood', u });
  const f = pxFrame(g, x, y, w, h, { color: kind, depth: 2, u });
  const light = kind === 'wood' || kind === 'night' || kind === 'stone';
  if (text !== '' && text != null) {
    centerLines(g, f, text, light ? { size, bold: true, color: color ?? UI.cream, outline: INK } : { size, bold: true, color: color ?? INK });
  }
  return f;
}

/** 꼬리표(작은 이름표): 가운데 (cx, cy). kind = p1(나)·p2(상대)·rose·butter·mint. 반환: 상자 */
export function pxTag(g, cx, cy, text, { kind = 'butter', size = 12, u = 2 } = {}) {
  const tw = textW(g, text, size, true) + 20;
  const th = pxSize(size) + 10;
  const x = Math.round(cx - tw / 2);
  const y = Math.round(cy - th / 2);
  const name = `tag_${kind}`;
  if (HAS_DOM) nine(g, name, x, y, tw, th, u);
  const f = HAS_DOM ? nineFace(name, x, y, tw, th, u) : { cx, cy };
  const dark = kind === 'p1' || kind === 'p2' || kind === 'rose';
  ptext(g, text, f.cx, f.cy, dark ? { size, bold: true, color: UI.cream, outline: INK, shadow: false } : { size, bold: true, color: INK });
  return { x, y, w: tw, h: th };
}

/** 리본(제목 띠): 가운데 (cx, cy). kind = butter·mint·rose·lilac·peach. 반환: 상자 */
export function pxRibbon(g, cx, cy, text, { kind = 'butter', size = 24, w, h, u = 2 } = {}) {
  const rw = w ?? Math.round(textW(g, text, size, true) + 64);
  const rh = h ?? pxSize(size) + 26;
  const x = Math.round(cx - rw / 2);
  const y = Math.round(cy - rh / 2);
  const name = `ribbon_${kind}`;
  if (HAS_DOM) nine(g, name, x, y, rw, rh, u);
  const f = HAS_DOM ? nineFace(name, x, y, rw, rh, u) : { cx, cy };
  ptext(g, text, f.cx, f.cy, { size, bold: true, color: UI.cream, outline: INK });
  return { x, y, w: rw, h: rh };
}

/**
 * 숫자판: 어두운 홈(게이지 틀) 안에 칸이 고정된 숫자(자릿수가 바뀌어도 글씨가 흔들리지 않음).
 *   digits  최소 자릿수(앞을 비움) · align: (x 기준) 'center'|'left'|'right' · y = 세로 가운데
 *   unit    숫자 뒤 작은 단위 글씨(예: '개', 's')
 */
export function pxCounter(g, x, y, value, { digits = 0, size = 24, color = UI.butter, align = 'center', box = true, unit = '', u = 2 } = {}) {
  const s = String(value).padStart(digits, ' ');
  const cell = textW(g, '0', size, true);
  const uw = unit ? textW(g, unit, 12, true) + 4 : 0;
  const pad = 8;
  const bw = cell * s.length + uw + pad * 2;
  const bh = pxSize(size) + 12;
  const x0 = Math.round(align === 'left' ? x : align === 'right' ? x - bw : x - bw / 2);
  const y0 = Math.round(y - bh / 2);
  if (box && HAS_DOM) nine(g, 'gauge', x0, y0, bw, bh, u);
  [...s].forEach((ch, i) => {
    if (ch !== ' ') ptext(g, ch, x0 + pad + cell * i + cell / 2, y, { size, bold: true, color, outline: INK, shadow: false });
  });
  if (unit) ptext(g, unit, x0 + pad + cell * s.length + 4, y + (pxSize(size) - 12) / 4, { size: 12, bold: true, color: UI.cream, align: 'left' });
  return { x: x0, y: y0, w: bw, h: bh };
}

/** 도트 아이콘 하나(pixel.js 그림: heart·star·check·cross·crown·clock·hand·note…). u = 배율 */
export function pxIcon(g, name, x, y, u = 2, opts) {
  if (HAS_DOM) spr(g, name, x, y, u, opts);
}
/** 이 색(PAL.me·PAL.opp·구경꾼 색)으로 그려지는 캐릭터 id — 그림을 아직 안 넣었으면(노드 검사기 등) null */
export function charIdOf(color) {
  return spriteFor(color)?.id ?? null;
}
/**
 * 캐릭터 발자국(pixel.js footprint) — 리듬 게임에서 "내가 친 탭" 표시. color = PAL.me / PAL.opp.
 * age = 찍은 지 ms(주면 "콩" 찍힘 움직임), 나머지(alpha·rot·flip·squash·scale)는 footprint 그대로.
 * 캐릭터를 모르면 같은 색 도트 점으로 대신한다.
 */
export function pxFoot(g, color, x, y, size = 24, { age, ...opts } = {}) {
  const id = charIdOf(color);
  if (!HAS_DOM || !id) return pxDisc(g, x, y, Math.round(size / 3), color);
  const pop = footPop(age);
  footprint(g, id, x, y, size, { ...opts, scale: (opts.scale ?? 1) * pop.scale, squash: opts.squash ?? pop.squash });
}
/**
 * 아이콘 줄(목숨·진행 점): n개 중 앞의 filled 개는 on, 나머지는 off 그림. (x, y) = 줄 가운데(align 'center') 또는 왼쪽 끝.
 */
export function pxIcons(g, x, y, n, filled, { on = 'heart', off = 'heartEmpty', u = 2, gap = 2, align = 'center' } = {}) {
  if (!HAS_DOM || n <= 0) return;
  const { w } = sprSize(on, u);
  const total = n * w + (n - 1) * gap;
  const x0 = Math.round(align === 'center' ? x - total / 2 : align === 'right' ? x - total : x);
  for (let i = 0; i < n; i++) {
    const name = i < filled ? on : off;
    if (name) spr(g, name, x0 + i * (w + gap) + w / 2, y, u);
  }
}

// =====================================================================
// 도트 층(pixelLayer): 기존 벡터 그리기 코드를 고치지 않고 도트처럼 보이게.
//   pixelLayer(g, (p) => { line(p, …); circle(p, …); }, { dot: 2 })
// fn 이 그리는 것을 놀이판 1/dot 해상도의 작은 캔버스에 같은 좌표계로 그린 뒤, 반투명 가장자리를 잘라(alpha 0/255)
// 이웃 픽셀 확대로 놀이판에 붙인다 → 선·호·타원의 가장자리가 도트 한 칸(dot 논리 px) 계단이 된다.
// 도트 격자는 놀이판 360×640 에 고정(main.js 가 setPixelBase 로 알려 준다) — 캐릭터·UI 도트(2px)와 같은 격자.
//   box    {x, y, w, h} 논리 px — 그 영역만 지우고 붙인다(작을수록 빠르다). 기본 놀이판 전체.
//   cache  문자열 키 — 키와 변환이 같으면 다시 그리지 않고 지난 그림을 붙인다(움직이지 않는 소품).
//   alpha  붙일 때 투명도(반투명 소품은 fn 안의 색 대신 이걸로 — 가장자리 자르기가 반투명 색을 지운다)
//   crisp  false 면 가장자리 자르기 생략(부드러운 도트)
// 글씨·스프라이트는 fn 안에 넣지 말 것(이미 도트다).
// =====================================================================
let PX_BASE = null;
/** main.js: 놀이판 좌표계(360×640)를 잡은 직후 부른다. 인자 없이 부르면 해제(현재 변환을 놀이판으로 본다). */
export function setPixelBase(g) {
  PX_BASE = g?.getTransform?.() ?? null;
}
const LAYERS = new Map();
let SCRATCH = null;
function layerCanvas(key, w, h) {
  let L = key ? LAYERS.get(key) : SCRATCH;
  if (!L || L.c.width < w || L.c.height < h) {
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    c.__pxLayer = true; // 화면 검사기: 도트 층(변환된 것)으로 센다
    L = { c, x: c.getContext('2d', { willReadFrequently: true }), sig: null };
    if (key) {
      if (LAYERS.size > 32) LAYERS.delete(LAYERS.keys().next().value);
      LAYERS.set(key, L);
    } else SCRATCH = L;
  }
  return L;
}
export const pixelStats = { calls: 0, redraws: 0, ms: 0 };
export function pixelLayer(g, fn, { dot = 2, box = null, cache = null, alpha = 1, crisp = true } = {}) {
  const t = g.getTransform?.();
  if (!t || typeof t.inverse !== 'function' || !HAS_DOM) return void fn(g);
  const t0 = performance.now();
  const base = PX_BASE ?? t;
  const bx = box ? Math.floor(box.x / dot) * dot : 0;
  const by = box ? Math.floor(box.y / dot) * dot : 0;
  const cw = Math.max(1, Math.ceil(((box ? box.x + box.w : W) - bx) / dot));
  const ch = Math.max(1, Math.ceil(((box ? box.y + box.h : H) - by) / dot));
  const rel = base.inverse().multiply(t);
  const L = layerCanvas(cache, cw, ch);
  const sig = cache ? `${cache}|${dot}|${bx},${by},${cw},${ch}|${[rel.a, rel.b, rel.c, rel.d, rel.e, rel.f].map((v) => v.toFixed(3)).join(',')}` : null;
  pixelStats.calls++;
  if (!cache || L.sig !== sig) {
    pixelStats.redraws++;
    const x = L.x;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, cw, ch);
    x.setTransform(new DOMMatrix().scaleSelf(1 / dot, 1 / dot).translateSelf(-bx, -by).multiplySelf(rel));
    x.save();
    fn(x);
    x.restore();
    if (crisp) {
      const img = x.getImageData(0, 0, cw, ch);
      const d = img.data;
      for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 128 ? 255 : 0;
      x.putImageData(img, 0, 0);
    }
    L.sig = sig;
  }
  g.save();
  g.setTransform(base);
  g.imageSmoothingEnabled = false;
  if (alpha !== 1) g.globalAlpha *= alpha;
  g.drawImage(L.c, 0, 0, cw, ch, bx, by, cw * dot, ch * dot);
  g.restore();
  pixelStats.ms += performance.now() - t0;
}

/**
 * 도트 지도: rows(문자열 배열)의 글자마다 pal[글자] 색으로 한 칸(u px)씩 칠한다. '.'(또는 pal에 없는 글자)은 투명.
 * 밋밋한 원·네모 대신 작은 물건을 손으로 그릴 때 쓴다(60px 아래 소품에 잘 맞는다). 좌표는 왼쪽 위, u 격자에 맞춘다.
 *   pxMap(g, ['.kk.', 'kook', '.kk.'], { k: INK, o: PAL.yellow }, x, y)
 * 움직이지 않는 큰 그림이면 pixelLayer(g, (p) => pxMap(p, …), { cache: '이름', box }) 로 감싸 한 번만 그린다.
 */
export function pxMap(g, rows, pal, x, y, u = 2) {
  const x0 = Math.round(x / u) * u;
  const y0 = Math.round(y / u) * u;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      const c = row[i];
      let n = 1;
      while (i + n < row.length && row[i + n] === c) n++;
      if (pal[c]) {
        g.fillStyle = pal[c];
        g.fillRect(x0 + i * u, y0 + j * u, n * u, u);
      }
      i += n;
    }
  });
}

// =====================================================================
// 움직임 도구(그리기 전용 — 판정과 무관). 짧은 팔다리 그대로 동작을 읽히게 하는 법:
//   ① 몸 전체가 움직인다: 웅크림(squash +) → 늘어남(squash −) → 숙임/젖힘(lean) → 폴짝(hop) → 착지 출렁(wobble)
//   ② 도구가 크게 돈다: 앞발은 거의 그대로, 도구만 쥔 점을 축으로 휘두르고 머리 쪽에 한두 장 잔상(arcTrail)
//   ③ 효과: 먼지(dustPuff) · 속도선(speedLines) · 몽글 팡(burstLabel pop) + 잠깐 멈춤(hitStop) + 살짝 흔들림(shakeAt) · 조각(chips) · 반짝(sparkles)
//   ④ 빠르기: 튀어나갈 땐 easeOut, 떨어질 땐 easeIn, 자리 잡을 땐 easeBack(살짝 넘쳤다 돌아옴)
// 모두 "그 일이 일어난 뒤 흐른 시간 d(ms)"만 받는 순수 함수라 게임은 이미 있는 시각(tapAt 등)만 넘기면 된다. 전부 2px 칸·fillRect.
// 쓰는 법·예: docs/MINIGAME_GUIDE.md 8-2.
// =====================================================================
export const clamp01 = (u) => (u < 0 ? 0 : u > 1 ? 1 : u);
/** d 가 t0→t1 사이 어디쯤인가(0..1) */
export const span = (d, t0, t1) => clamp01((d - t0) / (t1 - t0));
export const easeOut = (u) => 1 - (1 - clamp01(u)) ** 2;
export const easeIn = (u) => clamp01(u) ** 2;
export const easeInOut = (u) => ((u = clamp01(u)) < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u));
/** 살짝 넘쳤다가 돌아온다(0 → 1.1쯤 → 1) */
export const easeBack = (u) => {
  u = clamp01(u) - 1;
  return 1 + 2.70158 * u * u * u + 1.70158 * u * u;
};
/** 폴짝: d(0..dur) 동안 포물선으로 height 만큼 떴다 내려온다(밖이면 0). 발 y 에서 빼서 쓴다. */
export function hop(d, dur, height) {
  if (d <= 0 || d >= dur) return 0;
  const u = d / dur;
  return height * 4 * u * (1 - u);
}
/** 착지·타격 뒤 출렁: +amt(납작)에서 시작해 한 번 길어졌다 가라앉는다 → bean 의 squash 에 더한다 */
export function wobble(d, dur = 260, amt = 0.14, turns = 1.25) {
  if (d < 0 || d >= dur) return 0;
  const u = d / dur;
  return amt * (1 - u) * (1 - u) * Math.cos(u * turns * 2 * Math.PI);
}
/** 통 튀어나오는 크기: 0.6 → 1.1 → 1.0 (dur ms) */
export function popScale(d, dur = 140) {
  if (d <= 0) return 0.6;
  if (d >= dur) return 1;
  const u = d / dur;
  return u < 0.6 ? 0.6 + (0.5 * u) / 0.6 : 1.1 - (0.1 * (u - 0.6)) / 0.4;
}
/** 타격 순간 잠깐 멈춤: at 부터 hold ms 동안 시간이 멈춘 것처럼 d 를 바꿔 준다(그 뒤는 hold 만큼 늦게 흐른다) */
export function hitStop(d, at, hold = 50) {
  return d < at ? d : d < at + hold ? at : d - hold;
}
/** 타격 뒤 살짝 흔들림(2px 칸, 같은 d 면 늘 같은 값) → g.translate(o.x, o.y) */
export function shakeAt(d, dur = 80, px = 2) {
  if (d < 0 || d >= dur) return { x: 0, y: 0 };
  const i = Math.floor(d / 20);
  return { x: (i % 2 ? -1 : 1) * px, y: (i % 3 === 1 ? 1 : i % 3 === 2 ? -1 : 0) * px };
}
const snap2 = (v) => Math.round(v / 2) * 2;
// 작은 도트 뭉치(반지름 칸 수별 줄 반폭) — 먼지·반짝용. 외곽선은 연한 갈색 한 칸.
const PUFF = [[1], [1, 2, 1], [2, 3, 3, 2], [2, 3, 4, 4, 3, 2], [3, 4, 5, 5, 5, 4, 3]];
function puff(g, cx, cy, size, fill, edge) {
  const rows = PUFF[Math.max(0, Math.min(PUFF.length - 1, size))];
  const x = snap2(cx);
  const y0 = snap2(cy) - rows.length;
  if (edge) {
    g.fillStyle = edge;
    rows.forEach((w, j) => g.fillRect(x - w * 2 - 2, y0 + j * 2, w * 4 + 4, 2));
    g.fillRect(x - rows[0] * 2, y0 - 2, rows[0] * 4, 2);
    g.fillRect(x - rows[0] * 2, y0 + rows.length * 2, rows[0] * 4, 2);
  }
  g.fillStyle = fill;
  rows.forEach((w, j) => g.fillRect(x - w * 2, y0 + j * 2, w * 4, 2));
}
/**
 * 먼지 뭉치: 발 구를 때·착지·뛸 때 발밑에서 양옆(dir 0) 또는 한쪽(dir ±1)으로 퍼지며 떠오르다 작아져 사라진다.
 *   d = 생긴 뒤 흐른 시간. (x, y) = 발밑. n 개, spread 옆으로 퍼지는 거리, rise 떠오르는 높이, size 처음 크기(1~4)
 */
export function dustPuff(g, x, y, d, { n = 4, dur = 380, spread = 28, rise = 14, size = 4, dir = 0, color = '#fff8ea', edge = '#8b5e4a' } = {}) {
  if (d < 0 || d >= dur) return;
  const u = d / dur;
  const e = easeOut(u);
  for (let i = 0; i < n; i++) {
    const side = dir || (i % 2 ? 1 : -1);
    const far = 0.55 + 0.45 * (((i * 7) % 5) / 4);
    const sz = Math.max(0, Math.round(size - (i % 2) - u * (size + 0.5)));
    if (u > 0.8 && Math.floor(d / 40 + i) % 2) continue; // 끝은 깜빡이며 사라진다
    puff(g, x + side * (6 + spread * far * e), y - 3 - rise * e * (0.5 + 0.5 * ((i * 3) % 4) / 3), sz, color, edge);
  }
}
/**
 * 속도선: 움직이는 반대쪽에 짧은 흰 줄 몇 개(가로·세로만 — 사선은 도트가 깨진다).
 *   dir 'up' = 위로 솟는 중(줄은 아래에 세로로) · 'down' · 'left' · 'right'. (x, y) = 몸 가운데, w = 줄이 퍼지는 폭
 */
export function speedLines(g, x, y, d, { dir = 'up', dur = 180, n = 3, len = 16, w = 40, color = '#fffdf7', edge = '#8b5e4a' } = {}) {
  if (d < 0 || d >= dur) return;
  const u = d / dur;
  const L = snap2(len * (1 - u * 0.6));
  for (let pass = edge ? 0 : 1; pass < 2; pass++) { // 연갈색 테두리 → 흰 심 (밝은 배경에서도 보이게)
    const m = pass ? 0 : 2;
    g.fillStyle = pass ? color : edge;
    for (let i = 0; i < n; i++) {
      const off = snap2(((i + 0.5) / n - 0.5) * w);
      const lag = snap2(8 + ((i * 5) % 3) * 6 + u * 10);
      const l = Math.max(4, L - ((i * 3) % 2) * 4);
      if (dir === 'up') g.fillRect(snap2(x) + off - m, snap2(y) + lag - m, 2 + 2 * m, l + 2 * m);
      else if (dir === 'down') g.fillRect(snap2(x) + off - m, snap2(y) - lag - l - m, 2 + 2 * m, l + 2 * m);
      else if (dir === 'right') g.fillRect(snap2(x) - lag - l - m, snap2(y) + off - m, l + 2 * m, 2 + 2 * m);
      else g.fillRect(snap2(x) + lag - m, snap2(y) + off - m, l + 2 * m, 2 + 2 * m);
    }
  }
}
/**
 * 휘두른 잔상(초승달): 도구 머리가 지나간 호를 꼬리는 가늘게·머리 쪽은 굵게 칸으로 찍는다. 한두 프레임만 보여 준다.
 *   (cx, cy) = 쥔 점, R = 쥔 점 → 도구 머리(화면 px), a0 → a1 = 지나온 각(drawTool 과 같은 각: 0 = 앞, −π/2 = 위), flip = 왼쪽을 봄
 */
export function arcTrail(g, cx, cy, R, a0, a1, { flip = false, thick = 10, color = '#fffdf7', tail = '#ffe9a8', edge = '#c9a98c' } = {}) {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * R) / 3));
  const dir = flip ? -1 : 1;
  for (let pass = edge ? 0 : 1; pass < 2; pass++) { // 연갈색 테두리 → 속(꼬리는 연노랑, 머리 쪽은 흰색)
    const m = pass ? 0 : 2;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const a = a0 + (a1 - a0) * u;
      const t = Math.max(2, snap2(thick * (0.25 + 0.75 * u)));
      g.fillStyle = !pass ? edge : u < 0.45 ? tail : color;
      const px = cx + dir * Math.cos(a) * R;
      const py = cy + Math.sin(a) * R;
      g.fillRect(snap2(px - t / 2) - m, snap2(py - t / 2) - m, t + 2 * m, t + 2 * m);
    }
  }
}
/** 튀는 조각(나뭇조각·부스러기): (x, y) 에서 위로 부채꼴로 튀어 포물선으로 떨어진다. 잉크 테두리 네모 칸. */
export function chips(g, x, y, d, { n = 5, dur = 520, power = 70, fall = 60, color = '#f6d59a', w = 10, h = 6, spreadAng = 2.2 } = {}) {
  if (d < 0 || d >= dur) return;
  const u = d / dur;
  const e = easeOut(u);
  for (let i = 0; i < n; i++) {
    if (u > 0.8 && Math.floor(d / 40 + i) % 2) continue;
    const a = -Math.PI / 2 + ((i + 0.5) / n - 0.5) * spreadAng;
    const far = power * (0.7 + 0.3 * (((i * 5) % 4) / 3));
    const px = snap2(x + Math.cos(a) * far * e - w / 2);
    const py = snap2(y + Math.sin(a) * far * e + fall * u * u - h / 2);
    const tall = (i + Math.floor(d / 90)) % 2; // 구르듯 가로·세로가 번갈아 보인다
    const cw = tall ? h : w;
    const chh = tall ? w : h;
    g.fillStyle = INK;
    g.fillRect(px - 2, py - 2, cw + 4, chh + 4);
    g.fillStyle = color;
    g.fillRect(px, py, cw, chh);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.fillRect(px, py, cw, 2);
  }
}
/** 반짝이: (x, y) 둘레 r 안에서 작은 십자 반짝이 n 개가 차례로 피었다 진다(period ms 마다 되풀이). d = 시작 뒤 흐른 시간 */
export function sparkles(g, x, y, d, { n = 4, r = 34, period = 560, color = '#fff3b0', core = '#ffffff' } = {}) {
  if (d < 0) return;
  for (let i = 0; i < n; i++) {
    const ph = ((d + (i * period) / n) % period) / period;
    const turn = Math.floor((d + (i * period) / n) / period);
    const a = i * 2.4 + turn * 1.3;
    const cx = snap2(x + Math.cos(a) * r * (0.55 + 0.45 * ((i * 3 + turn) % 3) / 2));
    const cy = snap2(y + Math.sin(a) * r * 0.7);
    const s = ph < 0.2 ? 1 : ph < 0.5 ? 2 : ph < 0.7 ? 1 : 0; // 점 → 큰 십자 → 점 → 없음
    if (!s) continue;
    g.fillStyle = INK;
    if (s === 2) { g.fillRect(cx - 2, cy - 8, 6, 18); g.fillRect(cx - 8, cy - 2, 18, 6); }
    else { g.fillRect(cx - 2, cy - 4, 6, 10); g.fillRect(cx - 4, cy - 2, 10, 6); }
    g.fillStyle = color;
    if (s === 2) { g.fillRect(cx, cy - 6, 2, 14); g.fillRect(cx - 6, cy, 14, 2); }
    else { g.fillRect(cx, cy - 2, 2, 6); g.fillRect(cx - 2, cy, 6, 2); }
    g.fillStyle = core;
    g.fillRect(cx, cy, 2, 2);
  }
}
/**
 * 도구 휘두르기: 쥔 점(grip)을 축으로 도구를 ang 로 그리고, 바로 앞 프레임 각(from)에서 많이 돌았으면 머리 쪽에 잔상을 깐다.
 *   L = 쥔 점 → 도구 머리(칸). bean → swingTool → gripPaw 순서로 부른다. 그렸으면 true.
 */
export function swingTool(g, key, grip, k, ang, { flip = false, from = null, L = 24, thick = 10, trail = true } = {}) {
  if (trail && from != null && Math.abs(ang - from) > 0.3) arcTrail(g, grip.x, grip.y, L * 2 * k, from, ang, { flip, thick });
  return drawTool(g, key, ang, grip.x, grip.y, k, { flip });
}
/**
 * 톡 치기(북채·지휘봉 — 박자 게임은 누른 그 순간 닿아 있어야 한다): 누른 뒤 d ms 의 도구 각.
 * 누르자마자 닿은 각(hit)으로 가 hold 동안 머물고, back 까지 살짝 넘치며(easeBack) 든 각(up)으로 돌아간다. 잔상은 d < 50 일 때 up → hit.
 */
export function tapAng(d, up, hit, hold = 70, back = 260) {
  if (d < 0 || d >= back) return up;
  if (d < hold) return hit;
  return hit + (up - hit) * easeBack(span(d, hold, back));
}
/**
 * 기쁨 폴짝(도구를 쥔 채 — 만세 대신): joy = 시작 뒤 흐른 시간(음수면 아직) → { up 뜬 높이, squash, land 이번 착지 뒤 흐른 시간(-1 = 공중), beat 몇 번째 폴짝 }
 * 한 번 = 웅크림 60ms → 폴짝 300ms → 착지 출렁 160ms (period 520ms).
 */
export function joyHop(joy, height = 14, period = 520) {
  if (joy < 0) return { up: 0, squash: 0, land: -1, beat: -1 };
  const jd = joy % period;
  return {
    up: hop(jd - 60, 300, height),
    squash: jd < 60 ? 0.1 * (jd / 60) : jd < 360 ? -0.05 : wobble(jd - 360, 160, 0.1),
    land: jd >= 360 ? jd - 360 : -1,
    beat: Math.floor(joy / period),
  };
}
