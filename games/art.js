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

/** 충격 효과 (뾰족한 폭발 모양) */
export function burst(g, x, y, r, fill = PAL.yellow, spikes = 10, lw = 3) {
  const pts = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i * Math.PI) / spikes;
    const rr = i % 2 ? r * 0.55 : r;
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  poly(g, pts, fill, lw);
}

// ---------- 효과 글씨 맞춤(폭발·말풍선·팻말) ----------
// 회장 피드백 "펑 같은 건 글자가 거의 꽉차거나 삐져 나온듯한 느낌" — 원인: 틀 크기와 글씨 크기를 따로 정했다.
// 해결: 글씨를 먼저 재고 틀을 거기에 맞춘다. 폭발은 가시가 아니라 골짜기(0.55r)가 글씨 칸, 그 안에서도 10% 넘게 비운다.
const BURST_VALLEY = 0.55;
const BURST_FILL = 0.84; // 골짜기 대비 글씨 모서리 최대 거리(≤ 0.9 가 통과선, 도트 맞춤 흔들림만큼 더 비움)
const lineGap = 4;
const isBold = (size) => pxSize(size) >= 18;
/** (x,y) 가운데에 그린 글씨(외곽선 포함) 상자의 가장 먼 모서리 거리 */
function textReach(text, size) {
  const b = textBox(text, { size, bold: isBold(size), outline: true, gap: lineGap });
  return Math.max(Math.hypot(b.x0, b.y0), Math.hypot(b.x1, b.y0), Math.hypot(b.x0, b.y1), Math.hypot(b.x1, b.y1));
}
/** 글씨가 골짜기 안에 여유 있게 들어가는 최소 폭발 반지름 */
export function burstRadiusFor(text, size) {
  return Math.ceil(textReach(text, size) / (BURST_VALLEY * BURST_FILL)) + 1;
}
/** 반지름 r 폭발 골짜기에 들어가는 가장 큰 글씨 크기(size 이하, minSize 이상, 6의 배수). 없으면 0 */
export function burstTextSize(text, r, size, minSize = 18) {
  for (let s = pxSize(size); s >= Math.max(12, minSize); s -= 6) if (burstRadiusFor(text, s) <= r) return s;
  return 0;
}
/** 여러 줄(\n) 외곽선 글씨를 (x, y) 가운데에 */
export function labelLines(g, text, x, y, size, fill = PAL.white) {
  const lines = String(text).split('\n');
  const lh = pxSize(size) + lineGap;
  lines.forEach((l, i) => label(g, l, x, y + (i - (lines.length - 1) / 2) * lh, size, fill));
}
/**
 * 폭발 + 효과 글씨("펑!", "쾅!", "골인!"): 글씨를 재서 폭발 크기를 정한다 — 글씨가 골짜기(안쪽 0.55r) 안, 여백 10% 넘게.
 *   size     원하는 글자 크기 · minSize 읽히는 최소 크기(기본 18) · color 글자색 · fill 폭발색 · spikes · lw
 *   r        지금 폭발 반지름(커지는 애니메이션). 주면 r 는 그대로 두고 글씨를 그 안에 맞게 줄이며,
 *            minSize 로도 안 들어가면(아직 작을 때) 글씨를 그리지 않는다 — 폭발이 충분히 커진 뒤에 글씨가 나온다.
 *   minR/maxR  r 를 안 줄 때 자동 크기의 하한·상한(상한에 걸리면 글씨를 minSize 까지 줄인다)
 *   layer    폭발을 도트 층(pixelLayer)에 그린다(기본 true) · cache 도트 층 캐시 키 · alpha
 *   back     폭발 뒤에 먼저 그릴 것(예: 더 큰 주황 폭발) — (p, r) => {} , 같은 도트 층에
 * 반환 { r, size } (size 0 = 글씨 안 그림). 여러 줄은 '\n'.
 */
export function burstLabel(g, text, x, y, { size = 30, minSize = 18, color = PAL.white, fill = PAL.yellow, spikes = 12, lw = 3, r = null, minR = 0, maxR = 140, layer = true, cache = null, alpha = 1, back = null } = {}) {
  let s = pxSize(size);
  let R = r;
  if (R == null) {
    R = Math.max(minR, burstRadiusFor(text, s));
    if (R > maxR) {
      R = maxR;
      s = burstTextSize(text, R, size, minSize) || Math.max(12, pxSize(minSize));
    }
  } else s = text ? burstTextSize(text, R, size, minSize) : 0;
  const draw = (p) => {
    back?.(p, R);
    burst(p, x, y, R, fill, spikes, lw);
  };
  const pad = Math.ceil(R * 1.6) + 8;
  if (layer) pixelLayer(g, draw, { box: { x: x - pad, y: y - pad, w: 2 * pad, h: 2 * pad }, cache, alpha });
  else draw(g);
  if (text && s) labelLines(g, text, x, y, s, color);
  return { r: R, size: s };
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
const SIDE = new Set(['walkA', 'pass', 'walkB', 'grab']);
const OPT_POSE = { side: 'pass', grab: 'grab', reach: 'reach', cheer: 'cheer' };
function poseKey(mood, pose, squash, now) {
  if (pose === 'walk') return WALK[Math.floor(now / 125) % 4]; // 8fps
  if (pose === 'cheer') return Math.floor(now / 330) % 2 ? 'happy' : 'cheer';
  if (OPT_POSE[pose]) return OPT_POSE[pose];
  if (mood === 'happy') return 'happy';
  if (mood === 'sad') return 'sad';
  if (mood === 'ouch') return 'dizzy';
  if (mood === 'surprised') return 'surprised';
  if (mood === 'focus') return squash > 0.02 ? 'effort' : 'idle';
  return 'idle';
}

// 이번 프레임에 그릴 자세 그림과 변환(위치·찌그러짐·흔들림). drawSprite 와 손 쥐기(gripPaw·handOf)가 같은 값을 쓴다.
function spriteFrame(set, x, y, s, { mood, flip, squash, pose }, quiet = false) {
  const now = clock();
  const key = poseKey(mood, pose, squash, now);
  let img = set[key];
  // 자세 그림이 없으면 idle(같은 크기 기준)로만 대신한다. 한 장 그림(base)은 자세 묶음이 없는 경우(개발 도구)에만.
  if (!ready(img)) { if (!quiet) probe(`sprite:${key}`); img = set.idle; }
  const posed = ready(img);
  if (!posed && set.base && !set.idle) img = set.base;
  if (!ready(img)) { if (!quiet) probe('sprite:none'); return null; }
  const shown = posed && img === set[key] ? key : posed ? 'idle' : null; // 실제로 그려지는 자세 이름
  const side = posed && SIDE.has(key) && img === set[key];
  const h = 108 * s; // 보이는 몸 키
  let dy = 0;
  let sx = 1 + squash;
  let sy = 1 - squash;
  let rot = 0;
  if (!side) {
    if (mood === 'happy') dy = -Math.abs(Math.sin(now / 160)) * 8 * s;
    else if (mood === 'surprised') { sy += 0.08; sx -= 0.05; }
    else if (mood === 'sad' && !posed) { sy -= 0.08; sx += 0.06; }
    else if (mood === 'ouch') rot = Math.sin(now / 50) * 0.12;
    else if (mood === 'focus') { sx += Math.sin(now / 40) * 0.015; }
  }
  return { img, key: shown, posed, side, h, dy, sx: sx * (flip ? -1 : 1), sy, rot, now };
}
// 그림 좌표(256²)의 점 (px, py) → 화면 좌표 (자세 그림일 때만)
function framePoint(f, x, y, px, py) {
  const k = f.h / POSE_BODY; // 그림 1칸 = k 화면 px
  const lx = (px - 128) * k * f.sx;
  const ly = (py - POSE_FEET) * k * f.sy;
  const c = Math.cos(f.rot);
  const sn = Math.sin(f.rot);
  return { x: x + lx * c - ly * sn, y: y + f.dy + lx * sn + ly * c };
}

function drawSprite(g, set, x, y, s, { mood, flip, squash, pose }) {
  const f = spriteFrame(set, x, y, s, { mood, flip, squash, pose });
  if (!f) return false;
  const img = toned(f.img, CHAR_TONE); // 캐릭터는 살짝만 — 진하게 입히면 그늘진 것처럼 보인다(회장 피드백)
  const { side, h, dy, sy, now, posed } = f;
  g.save();
  g.translate(x, y + dy);
  shadow(g, 0, 2 - dy, 34 * s);
  g.rotate(f.rot);
  g.scale(f.sx, sy);
  g.imageSmoothingEnabled = false;
  if (posed) {
    const size = (h * 256) / POSE_BODY;
    g.drawImage(img, -size / 2, (-size * POSE_FEET) / 256, size, size);
  } else g.drawImage(img, -h / 2, -h, h, h);
  g.imageSmoothingEnabled = true;
  g.restore();
  if (side) return true;
  // 효과 (진짜 표정 그림이 있으면 눈물처럼 겹치는 것은 뺀다)
  const top = y + dy - h * sy;
  if (mood === 'happy') {
    star(g, x - 34 * s, top + 14 * s, 7 * s, PAL.yellow, 2);
    star(g, x + 36 * s, top + 4 * s, 5 * s, PAL.yellow, 2);
  } else if (mood === 'sad') {
    if (!posed) ellipse(g, x + (flip ? -1 : 1) * 22 * s, top + h * 0.52, 4 * s, 6 * s, '#7cc6ff', 2);
  } else if (mood === 'ouch') {
    for (let i = 0; i < 3; i++) {
      const a = now / 200 + (i * Math.PI * 2) / 3;
      star(g, x + Math.cos(a) * 30 * s, top + 6 * s + Math.sin(a) * 8 * s, 6 * s, PAL.yellow, 2);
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
 *   squash 찌그러짐 (점프 착지 등) -0.3..0.3
 *   pose  (선택) 'walk' 옆모습 걷기 반복 | 'side' 옆모습 서기 | 'grab' 옆모습 두 팔 앞으로 | 'reach' 두 팔 위로 | 'cheer' 만세 반복.
 *         옆모습은 오른쪽을 본다(flip이면 왼쪽). 없으면 mood에 맞는 앞모습 표정 그림.
 */
export function bean(g, x, y, s = 1, { color = PAL.me, mood = 'happy', flip = false, look = 0, squash = 0, pose } = {}) {
  const set = spriteFor(color);
  if (set && drawSprite(g, set, x, y, s, { mood, flip, squash, pose })) return;
  g.save();
  g.translate(x, y);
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
export function drawPic(g, key, x, y, w, h, { anchor = 'center', flip = false, rot = 0, alpha = 1 } = {}) {
  let img = pic(key);
  if (!img) return false;
  if (!/\/bg\d*$/.test(key)) img = toned(img, PROP_TONE); // 배경 말고 소품만 장면 빛에 맞춘다(약하게)
  g.save();
  g.globalAlpha *= alpha;
  if (anchor === 'topleft') g.translate(x + w / 2, y + h / 2);
  else if (anchor === 'bottom') g.translate(x, y - h / 2);
  else g.translate(x, y);
  if (rot) g.rotate(rot);
  if (flip) g.scale(-1, 1);
  g.imageSmoothingEnabled = false;
  g.drawImage(img, -w / 2, -h / 2, w, h);
  g.restore();
  return true;
}

// ---------- 손에 쥐기 (도구·소품을 캐릭터가 "쥔" 것처럼) ----------
// 캐릭터 그림은 앞발까지 한 장이라, 도구를 손 근처에 겹쳐 놓기만 하면 떠 보인다. 그래서 언제나 이 순서로 그린다:
//   ① bean(…)  몸   ② 도구 — 손잡이가 handOf(…) 쥔 점을 지나게   ③ gripPaw(…)  그 캐릭터 그림의 앞발만 도구 위에 다시 찍기
// 그러면 손잡이가 앞발 "뒤로" 들어가 주먹 위·아래(앞)로 삐져나와 쥔 것처럼 보인다. 앞발 색·모양은 캐릭터 그림 그대로다.
// 한 번에: holdItem(g, x, y, s, beanOpts, (g, hand) => { 도구 그리기 }) — 손잡이 끝을 hand(쥔 점)에 두면 된다.
//
// 앞발 위치표: 자세 그림(256², 오른쪽을 보는 쪽 기준) 좌표 [앞발 끝 x, 앞발 위 y, 앞발 아래 y].
//   grab  = 옆모습, 앞으로 뻗은 팔 끝(자세 그림에서 몸 윤곽 밖으로 튀어나온 줄들의 오른쪽 끝을 재서 적음).
//   reach = 앞모습 두 팔 위, 바라보는 쪽 앞발(왼쪽 앞발을 재서 좌우 대칭으로 옮김. 쥐는 왼쪽이 귀라 눈으로 잼).
//   그림을 다시 뽑으면 이 표도 다시 잰다(쥔 자리가 몇 px 어긋나면 도구가 다시 떠 보인다).
const GRIP = {
  rat: { grab: [186, 198, 217], reach: [196, 160, 178] },
  ox: { grab: [196, 176, 197], reach: [212, 134, 157] },
  tiger: { grab: [192, 174, 196], reach: [219, 134, 148] },
  rabbit: { grab: [188, 174, 198], reach: [201, 156, 176] },
  dragon: { grab: [199, 164, 190], reach: [217, 135, 151] },
  snake: { grab: [195, 174, 202], reach: [211, 154, 169] },
  horse: { grab: [203, 174, 196], reach: [213, 140, 164] },
  sheep: { grab: [204, 174, 198], reach: [207, 146, 172] },
  monkey: { grab: [195, 186, 210], reach: [219, 136, 156] },
  rooster: { grab: [208, 159, 186], reach: [232, 138, 164] },
  dog: { grab: [190, 160, 182], reach: [215, 132, 156] },
  pig: { grab: [188, 178, 201], reach: [203, 143, 159] },
};
const GRIP_ANY = { grab: [194, 174, 196], reach: [212, 138, 160] }; // 표에 없는 캐릭터
const GRIP_IN = { grab: 8, reach: 12 }; // 앞발 끝에서 쥔 점(주먹 가운데)까지 안쪽 거리(그림 px)
// 캐릭터별 예외: 닭의 날개 끝은 납작하고 길어 끝 8칸이면 손잡이를 날개 끝에 '걸친' 듯 헐겁다 → 더 안쪽(날개 깃 가운데)으로
const GRIP_IN_CHAR = { rooster: { grab: 13 } };
const GRIP_BACK = { grab: 16, reach: 26 }; // 다시 찍는 앞발 조각 너비(그림 px) — 팔 끝만, 몸통은 안 덮게

// 지금 그려질 자세 그림 + 그 자세의 앞발 [끝, 위, 아래] (side 'back' = 반대쪽 손: 앞모습 자세에서만 좌우 대칭)
function gripOf(x, y, s, { color = PAL.me, mood = 'happy', flip = false, squash = 0, pose, side = 'front' }) {
  const set = spriteFor(color);
  const f = set && spriteFrame(set, x, y, s, { mood, flip, squash, pose }, true);
  if (!f?.posed || !GRIP_IN[f.key]) return null;
  const row = (GRIP[set.id] ?? GRIP_ANY)[f.key];
  let [tip, top, bot] = row;
  const back = side === 'back' && f.key === 'reach';
  if (back) tip = 255 - tip;
  const inset = GRIP_IN_CHAR[set.id]?.[f.key] ?? GRIP_IN[f.key];
  return { f, tip, top, bot, key: f.key, dir: back ? -1 : 1, inset };
}

/**
 * bean() 캐릭터가 도구를 쥔 점(주먹 가운데). 도구 손잡이가 이 점을 지나게 그리고, 그 뒤에 gripPaw()로 앞발을 덮는다.
 * 옵션은 bean()에 준 것과 같게 { color, mood, flip, squash, pose } + side: 'front'(바라보는 쪽 손, 기본) | 'back'.
 * 쥐는 자세는 pose: 'grab'(옆모습 한 손 앞으로) 또는 'reach'(두 손 위로). 캐릭터 그림별로 잰 앞발 위치를 쓴다.
 * 그림이 없거나(노드 검사) 다른 자세면 예전 어림값(몸 옆 팔 끝).
 */
export function handOf(x, y, s = 1, opts = {}) {
  const gp = gripOf(x, y, s, opts);
  if (gp) return framePoint(gp.f, x, y, gp.tip - gp.dir * gp.inset, (gp.top + gp.bot) / 2);
  const { flip = false, side = 'front', pose } = opts;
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
  const gp = gripOf(x, y, s, opts);
  if (!gp) {
    if (spriteFor(opts.color ?? PAL.me)) return; // 그림은 있는데 쥐는 자세가 아님 — 덮지 않는다
    const h = handOf(x, y, s, opts);
    pxDisc(g, h.x, h.y, Math.max(4, Math.round(6 * s)), opts.color ?? PAL.me);
    return;
  }
  const { f } = gp;
  const k = f.h / POSE_BODY;
  const x0 = gp.dir > 0 ? gp.tip - GRIP_BACK[gp.key] : gp.tip - 1;
  const x1 = gp.dir > 0 ? gp.tip + 1 : gp.tip + GRIP_BACK[gp.key];
  const img = toned(f.img, CHAR_TONE);
  const size = (f.h * 256) / POSE_BODY;
  g.save();
  g.translate(x, y + f.dy);
  g.rotate(f.rot);
  g.scale(f.sx, f.sy);
  g.beginPath();
  g.rect((x0 - 128) * k, (gp.top - 1 - POSE_FEET) * k, (x1 - x0 + 1) * k, (gp.bot - gp.top + 3) * k);
  g.clip();
  g.imageSmoothingEnabled = false;
  g.drawImage(img, -size / 2, (-size * POSE_FEET) / 256, size, size);
  g.restore();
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
